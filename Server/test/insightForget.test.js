// "No thanks", settings that cannot be read, and how long visits stay.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { startTestMongo } from "./helpers/testMongo.js";
import { createInsightRouter } from "../routes/insight.routes.js";
import { parseBatch } from "../service/insightCollect.service.js";
import { addToBuffer, flush, resetBuffer } from "../service/insightBuffer.service.js";
import { acceptBatch, forgetVisitor } from "../service/insightAccept.service.js";
import { resetForgotten } from "../service/insightForgotten.service.js";
import * as settings from "../service/insightSettings.service.js";
import { InsightForgotten } from "../models/insightForgotten.model.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { PlatformSetting } from "../models/platformSetting.model.js";

const VISITOR = "22222222-2222-4222-8222-222222222222";
const DAY = 86400_000;
const BROWSER = "Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36";
let mongo;
let server;
let base;

before(async () => {
  mongo = await startTestMongo();
  await Promise.all([InsightVisit.init(), InsightForgotten.init()]);
  const app = express();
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
  await Promise.all([InsightVisit, InsightForgotten, PlatformSetting].map((m) => m.collection.deleteMany({})));
});

let n = 0;
const body = () => ({
  v: 1, visitId: `11111111-1111-4111-8111-${String(++n).padStart(12, "0")}`, visitorId: VISITOR, surface: "web",
  device: { type: "phone" }, items: [{ t: 0, k: "view", page: "/" }],
});
const accept = () => acceptBatch({ headers: { "user-agent": BROWSER }, cookies: {}, ip: "1.1.1.1" }, body());
const forget = (payload) => fetch(`${base}/forget`, { method: "POST", headers: { "content-type": "text/plain" }, body: payload });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const visits = () => InsightVisit.countDocuments();

test("a batch arriving after No thanks is not stored", async () => {
  await forgetVisitor(VISITOR, { againMs: 10 });
  await accept();
  await flush();
  assert.equal(await visits(), 0);
});

test("a flush skips visitors forgotten by another process", async () => {
  addToBuffer(parseBatch(body()));
  await InsightForgotten.collection.insertOne({ _id: VISITOR, at: new Date() });
  await flush();
  assert.equal(await visits(), 0);
});

test("forgotten ids are kept 7 days and deleted a second time", async () => {
  await forgetVisitor(VISITOR, { againMs: 30 });
  const ttl = (await InsightForgotten.collection.indexes()).find((i) => i.key.at);
  assert.equal(ttl.expireAfterSeconds, 7 * 24 * 60 * 60);
  // A write that was already on its way lands after the first delete.
  await InsightVisit.collection.insertOne({ visitId: "stray", visitorId: VISITOR, startedAt: new Date() });
  await sleep(200);
  assert.equal(await visits(), 0);
});

test("forget answers 204 only when really deleted", async (t) => {
  t.mock.method(console, "error", () => {});
  const ok = JSON.stringify({ visitorId: VISITOR });
  assert.equal((await forget(ok)).status, 204);
  assert.equal((await forget("not json")).status, 400);
  assert.equal((await forget(JSON.stringify({ visitorId: [VISITOR] }))).status, 400);
  assert.ok((await forget("x".repeat(60_000))).status >= 400);
  t.mock.method(InsightVisit, "deleteMany", async () => {
    throw new Error("down");
  });
  assert.equal((await forget(ok)).status, 500);
});

test("forget allows 120 a minute, then says 429", async () => {
  const router = createInsightRouter();
  const app = express().use("/x", router);
  const other = http.createServer(app);
  await new Promise((resolve) => other.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${other.address().port}/x/forget`;
  const statuses = [];
  for (let i = 0; i < 121; i++) statuses.push((await fetch(url, { method: "POST" })).status);
  other.close();
  assert.ok(statuses.slice(0, 120).every((s) => s === 400));
  assert.equal(statuses[120], 429);
});

const broken = (t) => t.mock.method(PlatformSetting, "findOne", () => {
  throw new Error("down");
});

test("settings never read mean tracking is off", async (t) => {
  t.mock.method(console, "error", () => {});
  broken(t);
  assert.equal((await settings.publicInsightSettings()).on, false);
  await accept();
  await flush();
  assert.equal(await visits(), 0);
});

test("a cached setting is used for 10 minutes after the database is lost", async (t) => {
  t.mock.method(console, "error", () => {});
  const start = Date.now();
  let now = start;
  t.mock.method(Date, "now", () => now);
  assert.equal((await settings.getInsightSettings()).on, true);
  broken(t);
  now = start + 9 * 60_000;
  assert.equal((await settings.getInsightSettings()).on, true);
  now = start + 11 * 60_000;
  assert.equal((await settings.getInsightSettings()).on, false);
});

test("the keep time applies with tracking off, from a daily timer", async (t) => {
  await PlatformSetting.collection.insertOne({ key: "platform", insights: { on: false, keepVisits: 30 } });
  const old = () => InsightVisit.collection.insertOne({ visitId: `old${++n}`, startedAt: new Date(Date.now() - 40 * DAY) });
  await old();
  await settings.purgeOldVisits();
  assert.equal(await visits(), 0);
  await old();
  const every = t.mock.method(globalThis, "setInterval", () => ({ unref: () => {} }));
  settings.startVisitPurge();
  const [work, ms] = every.mock.calls[0].arguments;
  assert.equal(ms, DAY);
  assert.equal(typeof work, "function");
  every.mock.restore();
  await sleep(300);
  assert.equal(await visits(), 0, "also runs once at the start");
});
