import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";
import { parseBatch } from "../service/insightCollect.service.js";
import { addToBuffer, flush, resetBuffer, waitingSizes } from "../service/insightBuffer.service.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { InsightMap } from "../models/insightMap.model.js";
import { InsightIssue } from "../models/insightIssue.model.js";

const MODELS = [InsightVisit, InsightCount, InsightMap, InsightIssue];
const NOW = new Date("2026-03-10T09:00:00Z");
let mongo;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all(MODELS.map((m) => m.init()));
});
after(() => mongo.stop());
beforeEach(async () => {
  resetBuffer();
  await Promise.all(MODELS.map((m) => m.collection.deleteMany({})));
});

const parse = (items, extra = {}, now = NOW) => parseBatch({
  v: 1, visitId: "11111111-1111-4111-8111-111111111111", visitorId: "22222222-2222-4222-8222-222222222222",
  surface: "web", activeMs: 3000, device: { type: "phone" }, source: { channel: "google" }, items, ...extra,
}, { now });

const later = [
  { t: 0, k: "view", page: "/event" },
  { t: 0, k: "step", page: "/event", name: "order_start", d: {} },
  { t: 0, k: "click", page: "/event", x: 1, y: 2, h: 900, label: "$gt", tag: "a" },
  { t: 0, k: "issue", page: "/event", kind: "js", text: "boom" },
];
const earlier = [
  { t: 60000, k: "view", page: "/" },
  { t: 50000, k: "step", page: "/", name: "order_start", d: {} },
  { t: 40000, k: "click", page: "/event", x: 1, y: 2, h: 1200, label: "$gt", tag: "a" },
];

test("batches merge in memory and in the database, whatever their order", async () => {
  addToBuffer(parse(later));
  await flush();
  addToBuffer(parse(earlier));
  addToBuffer(parse(later));
  assert.equal(waitingSizes().visits, 1);
  await flush();

  const [visit] = await InsightVisit.find().lean();
  assert.equal(visit.entry, "/");
  assert.equal(visit.exit, "/event");
  assert.equal(visit.pages, 3);
  assert.equal(visit.activeMs, 9000);
  assert.equal(visit.steps.order_start.toISOString(), "2026-03-10T08:59:10.000Z");
  assert.equal(visit.startedAt.toISOString(), "2026-03-10T08:59:00.000Z");
  assert.equal(visit.day, "2026-03-10");
  assert.equal(visit.hour, 11);
  assert.equal(visit.trouble.errors, 2);
  assert.equal(visit.userId, undefined);
  assert.equal(visit.timeline.length, 11);

  const map = await InsightMap.findOne({ kind: "click" }).lean();
  assert.deepEqual([map.cells["1_2"], map.n, map.height], [3, 3, 1200]);
  const button = await InsightCount.findOne({ kind: "button" }).lean();
  assert.deepEqual([button.n, button.key], [3, "gt"]);
  const issue = await InsightIssue.findOne().lean();
  assert.deepEqual([issue.count, issue.visitorCount, issue.state], [2, 1, "open"]);
});

test("a fixed problem opens again when it comes back", async () => {
  addToBuffer(parse(later));
  await flush();
  await InsightIssue.updateOne({}, { state: "fixed", fixedAt: new Date("2026-03-10T10:00:00Z") });
  addToBuffer(parse(later, {}, new Date("2026-03-10T09:30:00Z")));
  await flush();
  assert.equal((await InsightIssue.findOne().lean()).state, "fixed");
  addToBuffer(parse(later, {}, new Date("2026-03-11T09:00:00Z")));
  await flush();
  assert.equal((await InsightIssue.findOne().lean()).state, "open");
});

test("what waits is capped, dropping maps first", () => {
  addToBuffer(parse(later), { max: 4 });
  const sizes = waitingSizes();
  assert.equal(sizes.maps, 0);
  assert.equal(sizes.visits, 1);
  assert.ok(sizes.visits + sizes.counts + sizes.maps + sizes.issues <= 4);
});

test("a database failure is swallowed", async (t) => {
  const complaints = t.mock.method(console, "error", () => {});
  t.mock.method(InsightVisit.collection, "bulkWrite", async () => {
    throw new Error("down");
  });
  addToBuffer(parse(later));
  await flush();
  assert.equal(waitingSizes().visits, 0);
  assert.equal(complaints.mock.callCount(), 1);
});

test("old visits expire and ids are unique", async () => {
  const indexes = await InsightVisit.collection.indexes();
  const ttl = indexes.find((i) => i.key.startedAt === 1 && i.expireAfterSeconds);
  assert.equal(ttl.expireAfterSeconds, 180 * 24 * 60 * 60);
  assert.ok(indexes.find((i) => i.key.visitId === 1).unique);
});
