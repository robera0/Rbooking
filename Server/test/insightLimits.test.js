// What one anonymous sender can make the server do, and what slips past cleaning.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { parseBatch } from "../service/insightCollect.service.js";
import { resetKeyCaps } from "../service/insightKeys.service.js";
import { admit, resetBudget } from "../service/insightBudget.service.js";
import { INSIGHT_LIMITS as L } from "../utils/insightLimits.js";
import { cleanStack, cleanText, safeTag } from "../utils/insightClean.js";

const NOW = new Date("2026-03-10T09:00:00Z");
const HOUR = 3600_000;
const batch = (items, extra = {}) => ({
  v: 1, visitId: "11111111-1111-4111-8111-111111111111", visitorId: "22222222-2222-4222-8222-222222222222",
  surface: "web", activeMs: 1000, device: { type: "phone" }, items, ...extra,
});
const parse = (items, extra) => parseBatch(batch(items, extra), { now: NOW });
const fake = (id, extra = {}) => ({ visit: { visitId: id, timeline: [], ...extra }, counts: [], maps: [], issues: [] });
const from = (address, now = NOW, signedIn = false) => ({ address, now, signedIn });

beforeEach(() => {
  resetKeyCaps();
  resetBudget();
});

test("a batch keeps 20 problems and short timeline details", () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ t: 0, k: "issue", page: "/", kind: "js", text: `boom ${"x ".repeat(80)}${i % 9}` }));
  const out = parse(items);
  assert.equal(out.visit.trouble.errors, L.issuesPerBatch);
  assert.equal(out.visit.timeline.length, 20);
  assert.ok(out.visit.timeline.every((t) => t.detail.length <= 80));
});

test("new visits are capped per day; visits already seen carry on", (t) => {
  const log = t.mock.method(console, "warn", () => {});
  for (let i = 0; i < L.newVisitsPerDay; i++) assert.ok(admit(fake(`v${i}`), from("a", NOW, true)));
  assert.equal(admit(fake("late"), from("b", NOW, true)), null);
  assert.equal(admit(fake("later"), from("c", NOW, true)), null);
  assert.ok(admit(fake("v7"), from("a", NOW, true)));
  assert.equal(log.mock.callCount(), 1);
  assert.ok(admit(fake("late"), from("b", new Date(NOW.getTime() + 24 * HOUR), true)));
});

test("one address may start 300 anonymous visits an hour", (t) => {
  t.mock.method(console, "warn", () => {});
  for (let i = 0; i < 300; i++) assert.ok(admit(fake(`v${i}`), from("a")));
  assert.equal(admit(fake("x"), from("a")), null);
  assert.ok(admit(fake("y"), from("a", NOW, true)), "signed in people are not counted");
  assert.ok(admit(fake("z"), from("b")));
  assert.ok(admit(fake("x"), from("a", new Date(NOW.getTime() + HOUR))));
});

test("visit documents have a daily size budget", (t) => {
  t.mock.method(console, "warn", () => {});
  const heavy = [{ detail: "x".repeat(1_000_000) }];
  let stored = 0;
  while (stored < 100 && admit(fake(`v${stored}`, { timeline: heavy }), from("a", NOW, true))) stored++;
  assert.ok(stored >= 55 && stored <= 62, String(stored));
  const known = admit(fake("v0", { timeline: heavy, activeMs: 5 }), from("a", NOW, true));
  assert.equal(known.visit.activeMs, 5);
  assert.deepEqual(known.visit.timeline, [], "over budget a known visit grows no further");
});

test("new counter keys are capped a day", (t) => {
  t.mock.method(console, "warn", () => {});
  const rows = (from_, n) => Array.from({ length: n }, (_, i) => ({ day: "d", surface: "web", device: "phone", kind: "k", page: "/", key: String(from_ + i) }));
  const give = (counts) => admit({ ...fake("v"), counts }, from("a")).counts.length;
  assert.equal(give(rows(0, L.counterKeysPerDay + 5)), L.counterKeysPerDay);
  assert.equal(give(rows(0, 10)), 10, "keys already known still count");
  assert.equal(give(rows(50_000, 10)), 0);
});

test("200 hostile items are read in under 100 ms", () => {
  const runs = ["/", "a", "1 ", "@", "=-"].map((s) => s.repeat(5000));
  const items = Array.from({ length: 200 }, (_, i) => {
    const text = runs[i % runs.length];
    return i % 10 === 0
      ? { t: 0, k: "issue", page: "/", kind: "js", text, where: text, stack: text }
      : { t: 0, k: "click", page: text.slice(0, 300), x: 1, y: 1, h: 10, label: text, tag: "a" };
  });
  parse(items.slice(0, 5));
  const start = performance.now();
  parse(items);
  const ms = performance.now() - start;
  assert.ok(ms < 100, `${ms} ms`);
});

test("Ethiopic digits, odd separators and %40 are cleaned", () => {
  const secrets = [
    "፩፪፫፬፭፮", "0911/22/33/44", "0911,22,33,44", "0911.22.33.44", "0911 22 33 44", "0911-22-33-44", "abel%40example.com",
  ];
  for (const secret of secrets) {
    const out = cleanText(`call ${secret} now`);
    assert.ok(!out.includes(secret) && !out.includes("example.com"), `${secret} -> ${out}`);
  }
  assert.equal(cleanText("1,500 birr, 2 left"), "1,500 birr, 2 left");
});

test("text quoted inside a JSON error is dropped", () => {
  for (const message of [
    `Unexpected token 'A', "Abel Kebede" is not valid JSON`,
    `Unexpected token 'x', ..."name":"Abel Kebede"... is not valid JSON`,
  ]) {
    assert.ok(!cleanText(message).includes("Abel"), cleanText(message));
    assert.match(cleanText(message), /is not valid JSON/);
    assert.ok(!cleanStack(`SyntaxError: ${message}\n at parse (/assets/a.js:1:2)`).includes("Abel"));
  }
});

test("tags that look like a phone number or code are refused", () => {
  for (const good of ["ABEL25", "summer-2026", "summer2025-promo", "new_year_2026", "launch"]) assert.equal(safeTag(good), good);
  for (const bad of ["0911223344", "0911-22-33-44", "251 911 223 344", "call_09112", "፩፪፫፬፭", "CKD4X8PQ2M", "ORD-9F3K2L1A"]) {
    assert.equal(safeTag(bad), "", bad);
  }
});

test("ids must be text, not a list that looks like one", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const event = "64b0c0c0c0c0c0c0c0c0c0c0";
  assert.equal(parse([], { visitId: [id] }), null);
  assert.equal(parse([], { visitorId: [id] }), null);
  const out = parse([
    { t: 0, k: "view", page: "/", eventId: [event] },
    { t: 0, k: "step", page: "/", name: "order_made", d: { orderId: [event] } },
    { t: 0, k: "issue", page: "/", kind: "js", text: "boom", requestId: ["abcdef123456"] },
    { t: 0, k: "click", page: "/", x: 1, y: 1, h: 10, tag: ["a"] },
    { t: 0, k: "field", page: "/", name: ["email"], ms: 1 },
  ], { device: { type: "phone", os: ["iOS"], language: ["en"] }, recordingUrl: ["https://eu.posthog.com/a"] });
  assert.deepEqual([out.visit.events, out.orderClaims, out.issues[0].lastRequestId], [[], [], ""]);
  assert.deepEqual([out.visit.device.os, out.visit.device.language, out.visit.recordingUrl], ["", "", undefined]);
  assert.ok(out.counts.every((c) => c.kind !== "field" && !Array.isArray(c.key)));
  assert.ok(out.counts.some((c) => c.kind === "button" && c.key === "<element>"));
});

test("page height stops at 12,000", () => {
  const out = parse([{ t: 0, k: "click", page: "/", x: 1, y: 1, h: 90_000, tag: "a" }]);
  assert.equal(out.maps[0].height, 12_000);
});
