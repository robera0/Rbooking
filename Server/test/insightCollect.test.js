import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { parseBatch } from "../service/insightCollect.service.js";
import { resetKeyCaps } from "../service/insightKeys.service.js";

const NOW = new Date("2026-03-10T22:30:00Z"); // 01:30 on the 11th in Addis
const EVENT = "64b0c0c0c0c0c0c0c0c0c0c0";
const batch = (items, extra = {}) => ({
  v: 1, visitId: "11111111-1111-4111-8111-111111111111", visitorId: "22222222-2222-4222-8222-222222222222",
  surface: "web", isNew: true, activeMs: 4000,
  device: { type: "phone", os: "Android", browser: "Chrome", screen: 393, language: "am", connection: "3g" },
  source: { channel: "instagram", referrer: "https://l.instagram.com/?u=x", utmCampaign: "launch" },
  items, ...extra,
});
const parse = (items, extra) => parseBatch(batch(items, extra), { now: NOW });

beforeEach(() => resetKeyCaps());

test("bad batches are refused whole", () => {
  for (const bad of [null, "x", [], { v: 2 }, batch([], { visitId: "nope" }), batch([], { surface: "x" }), batch("x")]) {
    assert.equal(parseBatch(bad, { now: NOW }), null);
  }
});

test("views and steps become a visit patch and counters in Addis days", () => {
  const out = parse([
    { t: 3000, k: "view", page: "/events/:eventId", eventId: EVENT, entry: true },
    { t: 1000, k: "step", page: "/events/:eventId", name: "order_start", d: {} },
  ]);
  assert.equal(out.visit.day, "2026-03-11");
  assert.equal(out.visit.hour, 1);
  assert.equal(out.visit.entry.page, "/events/:eventId");
  assert.equal(out.visit.pages, 1);
  assert.equal(out.visit.device.screen, 400);
  assert.equal(out.visit.source.referrer, "l.instagram.com");
  assert.deepEqual(out.visit.events, [EVENT]);
  assert.ok(out.visit.steps.order_start instanceof Date);
  const view = out.counts.find((c) => c.kind === "view");
  assert.equal(view.n, 1);
  assert.equal(view.ms, 4000);
  assert.ok(out.counts.some((c) => c.kind === "event" && c.key === EVENT));
});

test("a userId in the body is ignored", () => {
  const out = parse([{ t: 0, k: "view", page: "/" }], { userId: EVENT, role: "admin" });
  assert.equal(out.visit.userId, undefined);
  assert.equal(out.visit.role, undefined);
});

test("unknown pages, names and injected keys are dropped or made safe", () => {
  const out = parse([
    { t: 0, k: "view", page: "/x.y$z" },
    { t: 0, k: "step", page: "/", name: "__proto__", d: {} },
    { t: 0, k: "step", page: "/", name: "a.b", d: {} },
    { t: 0, k: "move", page: "/", h: 900, cells: { "1_2": 3, "__proto__": 4, "a.b": 1, "99_1": 1, "1_900": 1 } },
    { t: 0, k: "section", page: "/", name: "$set", ms: 10 },
    { t: 0, k: "field", page: "/", name: "a.b", ms: 10 },
    { t: 0, k: "nonsense", page: "/" },
  ]);
  assert.equal(out.visit.entry.page, "/other");
  assert.deepEqual(Object.keys(out.visit.steps), []);
  const move = out.maps.find((m) => m.kind === "move");
  assert.deepEqual(Object.keys(move.cells), ["1_2"]);
  assert.ok(!out.counts.some((c) => c.kind === "section" || c.kind === "field"));
});

test("clicks fill the map and buttons without private text", () => {
  const click = { t: 0, page: "/", x: 3, y: 10, h: 2000, label: "Call 0911223344 | $x", tag: "button" };
  const out = parse([{ ...click, k: "click" }, { ...click, k: "rage" }, { ...click, k: "dead", x: 40 }]);
  assert.equal(out.maps.find((m) => m.kind === "click").cells["3_10"], 1);
  const button = out.counts.find((c) => c.kind === "button");
  assert.ok(!/0911|\||\$/.test(button.key), button.key);
  assert.equal(button.n, 1);
  assert.equal(button.n2, 1);
  assert.equal(out.visit.trouble.rage, 1);
  assert.ok(!JSON.stringify(out).includes("0911223344"));
});

test("searches, fields, sections, vitals, shares and refusals are counted", () => {
  const out = parse([
    { t: 0, k: "step", page: "/event", name: "search", d: { term: "Jazz", results: 0 } },
    { t: 0, k: "step", page: "/event", name: "receipt_refused", d: { reason: "WRONG_AMOUNT" } },
    { t: 0, k: "step", page: "/events/:eventId", name: "share", d: { how: "copy", eventId: EVENT } },
    { t: 0, k: "field", page: "/login", name: "email", ms: 500, empty: true },
    { t: 0, k: "fieldLast", page: "/login", name: "email" },
    { t: 0, k: "section", page: "/", name: "hero", ms: 900 },
    { t: 0, k: "vital", page: "/", name: "LCP", value: 5000 },
    { t: 0, k: "scroll", page: "/", to: 7 },
  ]);
  const has = (kind, key) => out.counts.find((c) => c.kind === kind && c.key === key);
  assert.ok(has("search", "jazz") && has("searchEmpty", "jazz"));
  assert.ok(has("step", "receipt_refused:WRONG_AMOUNT"));
  assert.ok(has("eventShare", EVENT) && has("share", "copy"));
  assert.equal(has("field", "email").n2, 1);
  assert.ok(has("fieldLast", "email"));
  assert.equal(has("section", "hero").ms, 900);
  assert.equal(has("vital", "LCP").n2, 1);
  assert.ok(has("netVital", "3g:LCP"));
  assert.equal(out.maps.find((m) => m.kind === "scroll").cells["0_7"], 1);
});

test("issues are cleaned and fingerprinted", () => {
  const issue = { t: 0, k: "issue", page: "/", kind: "request", text: "Failed for a@b.com", where: "/api/x?token=abc", status: 500, requestId: "abcdef123456" };
  const [first] = parse([issue]).issues;
  const [second] = parse([issue]).issues;
  assert.equal(first.fingerprint, second.fingerprint);
  assert.ok(!first.text.includes("a@b.com"));
  assert.equal(first.where, "/api/x");
  assert.equal(first.lastRequestId, "abcdef123456");
});

test("numbers that could be personal are never taken as names", () => {
  const out = parse([
    { t: 0, k: "step", page: "/", name: "signin_fail", d: { reason: "0911223344" } },
    { t: 0, k: "field", page: "/", name: "a0911223344", ms: 1 },
    { t: 0, k: "issue", page: "/", kind: "js", text: "x", requestId: "0911223344" },
  ]);
  assert.ok(!JSON.stringify([out.counts, out.visit]).includes("0911223344"));
  assert.equal(out.issues[0].lastRequestId, "");
});

test("order claims are listed for the server to check, never stored as is", () => {
  const out = parse([{ t: 0, k: "step", page: "/", name: "order_made", d: { orderId: EVENT } }]);
  assert.deepEqual(out.orderClaims, [EVENT]);
  assert.deepEqual(out.visit.orders, []);
});

test("a batch is capped at 200 items and new labels at 200 a page a day", () => {
  const many = Array.from({ length: 500 }, () => ({ t: 0, k: "view", page: "/" }));
  assert.equal(parse(many).visit.pages, 200);
  const clicks = (from) => Array.from({ length: 150 }, (_, i) => (
    { t: 0, k: "click", page: "/", x: 1, y: 1, h: 10, label: `b ${from + i}`, tag: "a" }));
  parse(clicks(0));
  const out = parse(clicks(150));
  const other = out.counts.find((c) => c.kind === "button" && c.key === "(other)");
  assert.equal(other.n, 100);
});
