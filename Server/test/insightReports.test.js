import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { parseBatch } from "../service/insightCollect.service.js";
import { addToBuffer, flush } from "../service/insightBuffer.service.js";
import { readFilters } from "../service/insightQuery.js";
import { summary } from "../service/insightSummary.service.js";
import { funnel } from "../service/insightFunnel.service.js";
import { sources } from "../service/insightSources.service.js";
import { pages } from "../service/insightPagesReport.service.js";
import { pageDetail } from "../service/insightPage.service.js";
import { events, searches } from "../service/insightEvents.service.js";
import { audience } from "../service/insightAudience.service.js";
import { issueList, setIssueState, visitDetail, visitList } from "../service/insightVisits.service.js";
import { findingsReport } from "../service/insightFindingsData.service.js";
import { exportCsv, csvCell } from "../service/insightExport.service.js";
import { moneyByOrganizer, sumMoney } from "../service/money.service.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { Event } from "../models/events.model.js";

const id = () => new mongoose.Types.ObjectId();
const EVENT = id();
const TIER = id();
const NOW = new Date("2026-03-10T09:00:00Z");
const query = { from: "2026-03-04", to: "2026-03-10" };
const filters = (more = {}) => readFilters({ ...query, ...more }, NOW);
let mongo;

const order = async (amount, extra = {}) => {
  const _id = id();
  await UserTicketModel.collection.insertOne({
    _id, userId: id(), ticketId: TIER, orderNo: String(_id), quantity: 2, totalAmount: amount, status: "paid", purchasedAt: NOW, ...extra,
  });
  return _id;
};

let count = 0;
const visit = ({ surface = "web", type = "phone", channel = "instagram", steps = [], orders = [], minutes = 0 }) => {
  count += 1;
  const tail = String(count).padStart(12, "0");
  const view = { t: 0, k: "view", page: "/events/:eventId", eventId: String(EVENT), entry: true };
  const parsed = parseBatch({
    v: 1, visitId: `11111111-1111-4111-8111-${tail}`, visitorId: `22222222-2222-4222-8222-${tail}`, surface,
    isNew: true, activeMs: 20000, device: { type, os: "Android", connection: "4g" }, source: { channel },
    items: [view, ...steps.map((name) => ({ t: 0, k: "step", page: "/events/:eventId", name, d: { term: "jazz", results: 0 } }))],
  }, { now: new Date(NOW.getTime() + minutes * 60000) });
  addToBuffer({ ...parsed, visit: { ...parsed.visit, orders: orders.map(String) } });
};

let shared;
before(async () => {
  mongo = await startTestMongo();
  await InsightVisit.init();
  await Event.collection.insertOne({ _id: EVENT, name: "=Jazz night", status: "published" });
  await TicketModel.collection.insertOne({ _id: TIER, eventId: EVENT });
  shared = await order(100);
  const pending = await order(50, { status: "pending" });
  const refunded = await order(30, { status: "refunded" });
  await order(500); // nobody's visit: a door sale, say
  await order(900, { purchasedAt: new Date("2026-01-01T00:00:00Z") });
  // Two visits claim the same order; the first one gets it.
  visit({ orders: [shared], steps: ["event_view", "tier_pick", "order_start", "receipt_ok", "search"] });
  visit({ orders: [shared], channel: "google", minutes: 5 });
  visit({ orders: [pending, refunded], channel: "google", type: "computer", steps: ["event_view", "tier_pick"] });
  visit({ surface: "telegram", channel: "telegram" });
  await flush();
});
after(() => mongo.stop());

test("summary money equals the Overview's", async () => {
  const data = await summary(filters());
  const { from, to } = filters().range;
  const overview = sumMoney(await moneyByOrganizer({ from, to }));
  assert.equal(data.current.revenue, overview.gross);
  assert.equal(data.current.revenue, 630);
  assert.equal(data.current.paidOrders, overview.orders);
  assert.equal(data.current.tickets, overview.tickets);
  assert.equal(data.current.orders, 4);
  assert.equal(data.current.visits, 4);
  assert.equal(data.current.visitors, 4);
  assert.equal(data.current.conversion, 25);
  assert.equal(data.current.bounceRate, 0);
  assert.equal(data.previous.visits, 0);
  assert.deepEqual(data.fromDatabase, ["orders", "paidOrders", "tickets", "revenue"]);
  assert.equal(data.series.length, 7);
  assert.equal(data.series.at(-1).revenue, 630);
});

test("with a filter only tracked orders are counted", async () => {
  const data = await summary(filters({ device: "computer" }));
  assert.deepEqual([data.current.visits, data.current.orders, data.current.revenue], [1, 2, 30]);
  assert.deepEqual(data.fromDatabase, []);
});

test("each order is credited once and the columns add up", async () => {
  const data = await sources(filters());
  const channel = Object.fromEntries(data.channels.map((c) => [c.name, c]));
  assert.deepEqual([channel.instagram.paidOrders, channel.instagram.revenue, channel.instagram.conversion], [1, 100, 100]);
  assert.deepEqual([channel.google.ordersStarted, channel.google.paidOrders, channel.google.revenue], [2, 0, 30]);
  assert.deepEqual([channel["Not tracked"].paidOrders, channel["Not tracked"].revenue], [1, 500]);
  assert.equal(data.channels.reduce((s, c) => s + c.revenue, 0), data.totals.revenue);
  assert.equal(data.channels.reduce((s, c) => s + c.ordersStarted, 0), data.totals.ordersStarted);
});

test("the funnel counts visits at each step, split by device", async () => {
  const data = await funnel(filters());
  // One visit pressed a ticket type and went no further: that is not a step.
  assert.deepEqual(data.buying.slice(0, 2).map((s) => [s.step, s.visits]), [["event_view", 2], ["order_start", 1]]);
  assert.equal(data.buying[1].percentOfPrevious, 50);
  const computer = data.split.find((s) => s.device === "computer");
  assert.equal(computer.buying[0].visits, 1);
});

test("pages, one page, events, searches and audience", async () => {
  const [page] = (await pages(filters())).pages;
  assert.deepEqual([page.page, page.views, page.visits, page.entries, page.exits], ["/events/:eventId", 4, 4, 4, 4]);
  assert.equal(page.avgActiveSeconds, 20);
  const detail = await pageDetail(filters(), "/events/:eventId");
  assert.equal(detail.maps.click.total, 0);
  assert.match(detail.samplePath, /^\/events\/.*[a-f0-9]{24}$/);
  await assert.rejects(pageDetail(filters(), "/nope"), { statusCode: 400 });
  const [event] = (await events(filters())).events;
  assert.deepEqual([event.views, event.visits, event.ordersStarted, event.paidOrders, event.revenue], [4, 4, 4, 2, 630]);
  assert.deepEqual((await searches(filters())).searches, [{ term: "jazz", times: 1, noResults: 1 }]);
  const who = await audience(filters());
  assert.equal(who.visitors.new, 4);
  assert.equal(who.visitGrid[1][12], 4);
  assert.equal(who.orderGrid[1][12], 3);
});

test("visits can be filtered and opened", async () => {
  assert.equal((await visitList(filters(), {})).total, 4);
  const unpaid = await visitList(filters(), { step: "tier_pick" });
  assert.equal(unpaid.total, 1);
  assert.equal((await visitList(filters(), { orderId: String(shared) })).total, 2);
  const detail = await visitDetail(unpaid.visits[0].visitId);
  assert.ok(detail.timeline.length >= 3);
  await assert.rejects(visitList(filters(), { userId: "x" }), { statusCode: 400 });
});

test("problems can be marked fixed", async () => {
  const parsed = parseBatch({
    v: 1, visitId: "11111111-1111-4111-8111-999999999999", visitorId: "22222222-2222-4222-8222-999999999999",
    surface: "web", items: [{ t: 0, k: "issue", page: "/", kind: "js", text: "boom" }],
  }, { now: NOW });
  addToBuffer(parsed);
  await flush();
  const [issue] = (await issueList(filters(), {})).issues;
  assert.equal(issue.visitors, 1);
  assert.equal((await setIssueState(issue.id, "fixed")).state, "fixed");
  assert.equal((await issueList(filters(), {})).issues.length, 0);
  await assert.rejects(setIssueState(issue.id, "gone"), { statusCode: 400 });
});

test("findings and CSV", async () => {
  assert.match((await findingsReport(filters())).findings[0].title, /Not enough data/);
  const csv = await exportCsv(filters(), "events");
  assert.ok(csv.includes("'=Jazz night"));
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  for (const start of ["=1", "+1", "-1", "@x"]) assert.equal(csvCell(start), `'${start}`);
  for (const table of ["daily", "sources", "pages", "searches"]) assert.ok((await exportCsv(filters(), table)).length > 10);
  await assert.rejects(exportCsv(filters(), "users"), { statusCode: 400 });
});

test("findings work on enough visits", async () => {
  for (let i = 0; i < 30; i++) visit({ channel: "tiktok" });
  await flush();
  const data = await findingsReport(filters());
  assert.ok(data.findings.some((f) => /TikTok/.test(f.title)), JSON.stringify(data.findings));
});

test("a range is at most 366 days", () => {
  const { range } = readFilters({ from: "2020-01-01", to: "2026-03-10" }, NOW);
  assert.equal(Math.round((range.to - range.from) / 86400000), 366);
  assert.throws(() => readFilters({ from: "yesterday" }, NOW), { statusCode: 400 });
});
