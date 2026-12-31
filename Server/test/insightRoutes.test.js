import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { startTestMongo } = await import("./helpers/testMongo.js");
const { createInsightRouter } = await import("../routes/insight.routes.js");
const { flush, resetBuffer } = await import("../service/insightBuffer.service.js");
const { resetForgotten } = await import("../service/insightForgotten.service.js");
const { InsightForgotten } = await import("../models/insightForgotten.model.js");
const settings = await import("../service/insightSettings.service.js");
const { InsightVisit } = await import("../models/insightVisit.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { PlatformSetting } = await import("../models/platformSetting.model.js");

const BROWSER = "Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36";
const VISITOR = "22222222-2222-4222-8222-222222222222";
const buyer = new mongoose.Types.ObjectId();
let mongo;
let server;
let base;

before(async () => {
  mongo = await startTestMongo();
  await InsightVisit.init();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/insights", createInsightRouter());
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/api/insights`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongo.stop();
});
beforeEach(async () => {
  resetBuffer();
  resetForgotten();
  settings.forgetInsightSettings();
  await Promise.all([InsightVisit, InsightForgotten, UserTicketModel, PlatformSetting].map((m) => m.collection.deleteMany({})));
});

let n = 0;
const visitId = () => `11111111-1111-4111-8111-${String(++n).padStart(12, "0")}`;
const body = (extra = {}) => ({
  v: 1, visitId: visitId(), visitorId: VISITOR, surface: "web", activeMs: 100, device: { type: "phone" },
  items: [{ t: 0, k: "view", page: "/" }], ...extra,
});
const cookie = (id, role) => `accessToken=${jwt.sign({ id: String(id), role }, process.env.ACCESS_TOKEN_SECRET)}`;
const send = async (payload, headers = {}, path = "/collect") => {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "text/plain", "user-agent": BROWSER, ...headers },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  await flush();
  return res.status;
};
const saved = () => InsightVisit.find().lean();
const order = async (userId) => (await UserTicketModel.collection.insertOne({ userId, orderNo: `o${++n}` })).insertedId;

test("a visit is stored, with the user taken only from the token", async () => {
  assert.equal(await send(body({ userId: String(buyer), role: "admin" })), 204);
  assert.equal(await send(body(), { cookie: "accessToken=garbage" }), 204);
  assert.equal(await send(body(), { cookie: cookie(buyer, "user") }), 204);
  const users = (await saved()).map((v) => v.userId && String(v.userId));
  assert.deepEqual(users.filter(Boolean), [String(buyer)]);
  assert.equal(users.length, 3);
});

test("super admins, bots and switched off tracking store nothing", async () => {
  assert.equal(await send(body(), { cookie: cookie(buyer, "super_admin") }), 204);
  assert.equal(await send(body(), { "user-agent": "Googlebot/2.1" }), 204);
  await PlatformSetting.collection.insertOne({ key: "platform", insights: { on: false } });
  settings.forgetInsightSettings();
  assert.equal(await send(body()), 204);
  assert.equal((await saved()).length, 0);
});

test("bad and oversized bodies answer 204 and store nothing", async () => {
  assert.equal(await send("not json"), 204);
  assert.equal(await send(body({ pad: "x".repeat(60000) })), 204);
  assert.equal(await send(body(), { "content-type": "application/json" }), 204);
  assert.equal((await saved()).length, 0);
});

test("an order counts only for the person who bought it", async () => {
  const mine = await order(buyer);
  const theirs = await order(new mongoose.Types.ObjectId());
  const items = [mine, theirs].map((id) => ({ t: 0, k: "step", page: "/", name: "order_made", d: { orderId: String(id) } }));
  await send(body({ items }), { cookie: cookie(buyer, "user") });
  await send(body({ items }));
  const orders = (await saved()).map((v) => v.orders.map(String));
  assert.deepEqual(orders.sort((a, b) => b.length - a.length), [[String(mine)], []]);
});

test("forget removes that visitor's visits only", async () => {
  await send(body());
  await send(body({ visitorId: "33333333-3333-4333-8333-333333333333" }));
  assert.equal(await send({ visitorId: VISITOR }, {}, "/forget"), 204);
  assert.equal((await saved()).length, 1);
  assert.equal(await send({ visitorId: { $ne: null } }, { "content-type": "application/json" }, "/forget"), 400);
  assert.equal((await saved()).length, 1);
});

test("one visit cannot send more than 40 batches a minute", async () => {
  const same = body();
  for (let i = 0; i < 45; i++) await send(same);
  assert.equal((await saved())[0].pages, 40);
});

test("the website is told the settings, and a recording key only when on", async () => {
  assert.deepEqual(await settings.publicInsightSettings(), { on: true, ask: false, recordings: null });
  const recordings = { on: true, key: `phc_${"a".repeat(30)}`, host: "https://eu.i.posthog.com" };
  await PlatformSetting.collection.insertOne({ key: "platform", insights: { ask: true, recordings } });
  settings.forgetInsightSettings();
  assert.deepEqual(await settings.publicInsightSettings(), {
    on: true, ask: true, recordings: { key: recordings.key, host: recordings.host },
  });
});

test("settings are checked before they are saved", () => {
  const current = { on: true, ask: false, keepVisits: 180, recordings: { on: false, key: "", host: "https://eu.i.posthog.com" } };
  const check = (change) => () => settings.validateInsightSettings(current, change);
  for (const bad of [{}, { on: "yes" }, { keepVisits: 5 }, { recordings: { on: true } },
    { recordings: { host: "https://evil.example" } }, { recordings: { key: "phc_short" } }]) {
    assert.throws(check(bad), { statusCode: 400 }, JSON.stringify(bad));
  }
  assert.equal(settings.validateInsightSettings(current, { ask: true, extra: 1 }).ask, true);
});
