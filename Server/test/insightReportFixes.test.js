// Report arithmetic that a security review found could mislead.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { parseBatch } from "../service/insightCollect.service.js";
import { addToBuffer, flush, resetBuffer, waitingBytes, waitingSizes } from "../service/insightBuffer.service.js";
import { readFilters } from "../service/insightQuery.js";
import { summary } from "../service/insightSummary.service.js";
import { sources } from "../service/insightSources.service.js";
import { funnel } from "../service/insightFunnel.service.js";
import { pages } from "../service/insightPagesReport.service.js";
import { visitList } from "../service/insightVisits.service.js";
import * as settings from "../service/insightSettings.service.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { PlatformSetting } from "../models/platformSetting.model.js";

const NOW = new Date("2026-03-10T09:00:00Z");
const query = { from: "2026-03-04", to: "2026-03-10" };
const filters = () => readFilters(query, NOW);
let mongo;

before(async () => {
  mongo = await startTestMongo();
  await InsightVisit.init();
});
after(() => mongo.stop());
beforeEach(async () => {
  resetBuffer();
  settings.forgetInsightSettings();
  await Promise.all([InsightVisit, InsightCount, UserTicketModel, PlatformSetting].map((m) => m.collection.deleteMany({})));
});

let n = 0;
const parsed = (items, extra = {}, now = NOW) => {
  const tail = String(++n).padStart(12, "0");
  return parseBatch({
    v: 1, visitId: `11111111-1111-4111-8111-${tail}`, visitorId: `22222222-2222-4222-8222-${tail}`, surface: "web",
    activeMs: 4000, device: { type: "phone" }, source: { channel: "google" }, items, ...extra,
  }, { now });
};
const view = (page) => ({ t: 0, k: "view", page });
const step = (name) => ({ t: 0, k: "step", page: "/", name, d: {} });

test("conversion counts only visits that started in the period", async () => {
  const order = new mongoose.Types.ObjectId();
  await UserTicketModel.collection.insertOne({ _id: order, orderNo: "a", status: "paid", totalAmount: 10, quantity: 1, purchasedAt: NOW });
  const early = parsed([view("/")], {}, new Date("2026-03-02T09:00:00Z"));
  addToBuffer({ ...early, visit: { ...early.visit, orders: [String(order)] } });
  addToBuffer(parsed([view("/")]));
  await flush();
  assert.equal((await summary(filters())).current.conversion, 0);
  const google = (await sources(filters())).channels.find((c) => c.name === "google");
  assert.deepEqual([google.paidOrders, google.conversion], [1, 0]);
});

test("a step larger than the one before is shown as 100 with a flag", async () => {
  addToBuffer(parsed([view("/"), step("event_view")]));
  addToBuffer(parsed([view("/"), step("order_start")]));
  addToBuffer(parsed([view("/"), step("order_start")]));
  await flush();
  const [first, second] = (await funnel(filters())).buying;
  assert.deepEqual([first.more, second.percentOfPrevious, second.more], [false, 100, true]);
});

test("time on page is credited to the page sent, with no items", () => {
  const out = parsed([], { page: "/event", activeMs: 7000 });
  assert.deepEqual(out.counts.map((c) => [c.kind, c.page, c.n, c.ms]), [["view", "/event", 0, 7000]]);
  assert.equal(parsed([], { activeMs: 7000 }).counts.length, 0);
});

test("pages a visit saw are kept apart from the timeline", async () => {
  const many = parsed([view("/"), ...Array.from({ length: 150 }, () => view("/event"))]);
  assert.deepEqual([...many.visit.seen].sort(), ["/", "/event"]);
  addToBuffer(many);
  await flush();
  addToBuffer({ ...many, visit: { ...many.visit, seen: ["/venues", "/"] } });
  await flush();
  await InsightVisit.updateMany({}, { $set: { timeline: [] } });
  const [saved] = await InsightVisit.find().lean();
  assert.deepEqual([...saved.seen].sort(), ["/", "/event", "/venues"]);
  const rows = (await pages(filters())).pages;
  assert.equal(rows.find((p) => p.page === "/event").visits, 1);
  assert.equal((await visitList(filters(), { page: "/event" })).total, 1);
});

test("what waits is capped by size, visits included, oldest first", () => {
  const big = () => {
    const one = parsed([view("/")]);
    return { ...one, visit: { ...one.visit, timeline: [{ detail: "x".repeat(10_000) }] } };
  };
  const items = Array.from({ length: 10 }, big);
  items.forEach((item) => addToBuffer(item, { maxBytes: 40_000 }));
  assert.ok(waitingBytes() <= 40_000, String(waitingBytes()));
  assert.ok(waitingSizes().visits >= 1 && waitingSizes().visits < 4);
});

test("a range older than the keep time says so", async () => {
  await PlatformSetting.collection.insertOne({ key: "platform", insights: { keepVisits: 30 } });
  const now = new Date();
  assert.equal((await summary(readFilters({}, now))).visitsKeptDays, null);
  const long = readFilters({ from: new Date(now.getTime() - 90 * 86400_000).toISOString().slice(0, 10) }, now);
  assert.equal((await summary(long)).visitsKeptDays, 30);
});

test("today is compared with the period before up to the same time of day", () => {
  const now = new Date("2026-03-10T09:30:00Z");
  const { range } = readFilters({ from: "2026-03-04", to: "2026-03-10" }, now);
  assert.equal(range.previous.from.toISOString(), "2026-02-24T21:00:00.000Z");
  assert.equal(range.previous.to.toISOString(), "2026-03-03T09:30:00.000Z");
  assert.equal(range.previous.toDay, "2026-03-03");
  const past = readFilters({ from: "2026-03-01", to: "2026-03-07" }, now).range;
  assert.equal(past.previous.to.getTime(), past.from.getTime());
});
