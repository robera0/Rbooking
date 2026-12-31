import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { describeEntry } from "../utils/activityEntry.js";
import { getActivityFeed, getOrderTimeline } from "../service/activityFeed.service.js";
import { AuditLog } from "../models/auditLog.model.js";
import { UserModel } from "../models/user.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";

const DAY = "2026-12-20";
let mongo;
let dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "activity-"));
  process.env.LOG_DIR = dir;
  mongo = await startTestMongo();
});
after(async () => {
  await mongo.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await Promise.all([AuditLog, UserModel, UserTicketModel].map((m) => m.collection.deleteMany({})));
  for (const file of fs.readdirSync(dir)) fs.rmSync(path.join(dir, file));
});

const request = (time, route, status, extra = {}) => ({
  time: `${DAY}T${time}.000Z`, level: status < 400 ? "info" : "warn", event: "request",
  method: "POST", route, path: route, status, ...extra,
});
const writeLog = (name, entries) =>
  fs.writeFileSync(path.join(dir, name), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");

test("a request is described in plain words with its outcome", () => {
  const failed = describeEntry(request("10:00:00", "/api/auth/ticket/:userTicketId/verify", 400, { message: "Amount is short" }));
  assert.equal(failed.category, "payments");
  assert.equal(failed.outcome, "failed");
  assert.equal(failed.title, "Payment check failed");
  assert.equal(failed.detail, "Amount is short");
  assert.equal(describeEntry(request("10:00:00", "/api/auth/login", 200)).title, "Signed in");
});

test("page views and successful super admin requests are left out", () => {
  assert.equal(describeEntry({ ...request("10:00:00", "/api/events", 200), method: "GET" }), null);
  assert.equal(describeEntry({ ...request("10:00:00", "/api/auth/super_admin/overview", 401), method: "GET" }), null);
  // Already listed from the audit log, with a clearer message.
  assert.equal(describeEntry(request("10:00:00", "/api/auth/super_admin/settings", 200)), null);
});

test("the feed mixes successes, failures and admin actions, newest first", async () => {
  const user = await UserModel.create({ email: "buyer@x.test", password: "x", role: "user" });
  writeLog(`app-${DAY}.log`, [
    request("09:00:00", "/api/auth/login", 200, { user: { id: String(user._id) } }),
    request("11:00:00", "/api/auth/ticket/:ticketId/purchase", 400, { message: "Not enough tickets available" }),
  ]);
  await AuditLog.collection.insertOne({
    action: "settings.update", message: "Platform settings updated", actorEmail: "a@x.test",
    createdAt: new Date(`${DAY}T10:00:00Z`),
  });
  const feed = await getActivityFeed({ date: DAY });
  assert.deepEqual(feed.entries.map((e) => e.category), ["payments", "admin", "signin"]);
  assert.equal(feed.entries[2].who, "buyer@x.test");
  assert.equal(feed.counts.failed, 1);

  const failed = await getActivityFeed({ date: DAY, outcome: "failed" });
  assert.equal(failed.total, 1);
  const found = await getActivityFeed({ date: DAY, q: "buyer@x" });
  assert.equal(found.total, 1);
});

test("search reaches past the newest entries and finds an order number", async () => {
  const { insertedId } = await UserTicketModel.collection.insertOne({ orderNo: "ORD-OLD" });
  const older = request("01:00:00", "/api/auth/ticket/:userTicketId/verify", 400, { path: `/api/auth/ticket/${insertedId}/verify`, message: "Amount is short" });
  const signin = request("01:00:01", "/api/auth/login", 401, { body: { email: "a***@x.test" } });
  const noise = Array.from({ length: 6000 }, () => request("12:00:00", "/api/auth/logout", 200));
  writeLog(`app-${DAY}.log`, [older, signin, ...noise]);
  assert.equal((await getActivityFeed({ date: DAY, q: "ORD-OLD" })).total, 1);
  assert.equal((await getActivityFeed({ date: DAY, outcome: "failed", category: "payments" })).total, 1);
  const failedSignIn = await getActivityFeed({ date: DAY, q: "a***@x" });
  assert.equal(failedSignIn.entries[0].who, "a***@x.test");
});

test("bad input is refused", async () => {
  await assert.rejects(getActivityFeed({ date: "../etc" }), /date/i);
  await assert.rejects(getActivityFeed({ category: "nope" }), /category/i);
  await assert.rejects(getOrderTimeline("nope"), /not found/i);
});

test("an order's timeline shows what happened to it in order", async () => {
  const { insertedId } = await UserTicketModel.collection.insertOne({
    orderNo: "ORD-1", quantity: 2, totalAmount: 1000, status: "pending",
    createdAt: new Date(`${DAY}T08:00:00Z`), expiresAt: new Date(`${DAY}T08:30:00Z`),
  });
  writeLog(`app-${DAY}.log`, [
    request("08:05:00", "/api/auth/ticket/:userTicketId/verify", 400, {
      path: `/api/auth/ticket/${insertedId}/verify`, message: "Amount is short",
    }),
    // The admin panel's own order list failing to load is not part of the order.
    request("08:06:00", "/api/auth/super_admin/orders/:orderId", 400, {
      method: "GET", path: "/api/auth/super_admin/orders/receipt-attempts", query: { ids: String(insertedId) }, message: "Invalid order id",
    }),
  ]);
  const timeline = await getOrderTimeline(String(insertedId));
  assert.deepEqual(timeline.map((s) => s.title), ["Order created", "Payment check failed", "Payment window ends"]);
});
