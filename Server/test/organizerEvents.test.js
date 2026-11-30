import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { startTestMongo } from "./helpers/testMongo.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserModel } from "../models/user.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import redisClient from "../config/redis.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";
process.env.API_KEY ||= "test-key";

const { default: adminRouter } = await import("../routes/admin.routes.js");
const { default: SuperAdminRouter } = await import("../routes/superAdmin.routes.js");

let server;
let base;
let mongo;
let seeded;
const models = [Event, TicketModel, UserModel, AdminProfile, UserTicketModel];

before(async () => {
  mongo = await startTestMongo();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth/admin", adminRouter);
  app.use("/api/auth/super_admin", SuperAdminRouter);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/api/auth`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongo.stop();
  await redisClient.quit().catch(() => {});
});

beforeEach(async () => {
  await Promise.all(models.map((m) => m.deleteMany({})));
  seeded = await seed();
});

const get = async (path, who) => {
  const token = jwt.sign(
    { id: String(who.user._id), email: who.user.email, role: who.role },
    process.env.ACCESS_TOKEN_SECRET,
  );
  const res = await fetch(`${base}${path}`, { headers: { Cookie: `accessToken=${token}` } });
  return { status: res.status, body: await res.json() };
};

async function seed() {
  const root = await UserModel.create({ email: "root@example.com", password: "x", role: "super_admin" });
  const orgUser = await UserModel.create({ email: "org@example.com", password: "x", role: "admin" });
  const org = await AdminProfile.create({
    userId: orgUser._id, firstName: "Org", lastName: "One", email: "org@example.com",
    phone: "+251900000000", organizationName: "Org One",
  });
  const start = new Date(Date.now() + 7 * 864e5);
  const mk = (name, extra = {}) =>
    Event.create({
      type: "generic", name, adminId: org._id, status: "published",
      dates: { start: { dateTime: start } },
      links: { venues: { name: "Hall", city: "Addis Ababa" } },
      ...extra,
    });
  const live = await mk("Live Event");
  const deleted = await mk("Deleted Event", { deletedAt: new Date() });
  const tier = await TicketModel.create({
    eventId: deleted._id, name: "GA", price: 500, totalQuantity: 10, availableQuantity: 8,
  });
  const buyer = await UserModel.create({ email: "buyer@example.com", password: "x" });
  await UserTicketModel.create({
    userId: buyer._id, ticketId: tier._id, orderNo: "ORD-DEL", isVerified: true,
    quantity: 2, totalAmount: 1000, status: "paid", purchasedAt: new Date(),
  });
  return { root: { user: root, role: "super_admin" }, org: { user: orgUser, role: "admin" }, live, deleted };
}

test("organizer events list hides soft-deleted events", async () => {
  const res = await get("/admin/events", seeded.org);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.events.map((e) => e.name), ["Live Event"]);
});

test("dashboard counts only non-deleted events but keeps past revenue", async () => {
  const res = await get("/admin/analytics/dashboard", seeded.org);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.events.total, 1);
  assert.equal(res.body.data.revenue.totalEarnings, 1000);
  assert.equal(res.body.data.bookings.total, 1);
});

test("this change leaves the super admin legacy events list alone", async () => {
  const res = await get("/super_admin/all_events", seeded.root);
  assert.equal(res.status, 200);
  const names = (res.body.events || []).map((e) => e.name);
  assert.ok(names.includes("Live Event"));
  assert.ok(names.includes("Deleted Event"), `names: ${names.join(",")}`);
});
