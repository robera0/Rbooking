import { test } from "node:test";
import assert from "node:assert/strict";
import { eventDisplayStatus } from "./eventDisplayStatus.js";
import { isEventEnded } from "./extrasEligibility.js";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const HOUR = 3_600_000;
const iso = (ms) => new Date(NOW + ms).toISOString();
const live = {
  status: "published",
  dates: { start: { dateTime: iso(HOUR) }, end: { dateTime: iso(2 * HOUR) } },
};
const key = (event) => eventDisplayStatus(event, NOW).key;

test("normal published upcoming event is live", () => {
  assert.deepEqual(eventDisplayStatus(live, NOW), { key: "live", label: "Active" });
});

test("cancelled and archived win over everything below them", () => {
  assert.equal(key({ ...live, status: "cancelled" }), "cancelled");
  assert.equal(key({ ...live, status: "archived" }), "archived");
  const pastArchived = { status: "archived", dates: { end: { dateTime: iso(-HOUR) } } };
  assert.equal(key(pastArchived), "archived");
  assert.equal(key({ ...live, status: "cancelled", tickets: [{ availableQuantity: 0 }] }), "cancelled");
});

test("deleted wins over cancelled", () => {
  assert.equal(key({ ...live, status: "cancelled", deletedAt: iso(-HOUR) }), "deleted");
});

test("ended by end time, or by start time when there is no end", () => {
  assert.equal(key({ status: "published", dates: { end: { dateTime: iso(-1) } } }), "ended");
  assert.equal(key({ status: "published", dates: { start: { dateTime: iso(-HOUR) } } }), "ended");
  assert.equal(key({ status: "published", dates: { start: { dateTime: iso(-HOUR) }, end: { dateTime: iso(HOUR) } } }), "live");
});

test("ended wins over draft and sold out", () => {
  assert.equal(key({ status: "draft", dates: { end: { dateTime: iso(-HOUR) } } }), "ended");
  assert.equal(key({ ...live, dates: { end: { dateTime: iso(-HOUR) } }, tickets: [{ availableQuantity: 0 }] }), "ended");
});

test("draft beats sold out; draft without dates is a draft", () => {
  assert.equal(key({ status: "draft", tickets: [{ availableQuantity: 0 }] }), "draft");
  assert.equal(key({ status: "draft" }), "draft");
});

test("sold out only when every known ticket has no seats left", () => {
  assert.equal(key({ ...live, tickets: [{ availableQuantity: 0 }, { availableQuantity: 0 }] }), "sold_out");
  assert.equal(key({ ...live, tickets: [{ availableQuantity: 0 }, { availableQuantity: 3 }] }), "live");
  assert.equal(key({ ...live, tickets: [] }), "live");
  assert.equal(key({ ...live, tickets: [{}] }), "live");
  assert.equal(key({ ...live, status: "sold_out" }), "sold_out");
});

test("unknown status with no other signal is not mislabelled Sold Out", () => {
  assert.equal(key({ status: "weird", dates: live.dates }), "live");
  assert.equal(key({}, NOW), "live");
});

test("postponed wins over ended and sold out, but not over cancelled", () => {
  const postponed = { status: "published", dates: { status: { code: "postponed" }, start: { dateTime: iso(-HOUR) } } };
  assert.equal(key(postponed), "postponed");
  assert.equal(key({ ...postponed, sales: { soldOut: true } }), "postponed");
  assert.equal(key({ ...postponed, status: "cancelled" }), "cancelled");
});

test("a date-TBD postponed event is never ended", () => {
  const event = { status: "published", dates: { dateTbd: true, start: { dateTime: iso(-HOUR) } } };
  assert.equal(isEventEnded(event, NOW), false);
});

test("sold out from the sales figures", () => {
  assert.equal(key({ ...live, sales: { soldOut: true } }), "sold_out");
  assert.equal(key({ ...live, sales: { soldOut: false } }), "live");
});

test("no event", () => {
  assert.equal(eventDisplayStatus(null, NOW).key, "live");
});

test("isEventEnded boundary and invalid dates", () => {
  assert.equal(isEventEnded({ dates: { end: { dateTime: iso(0) } } }, NOW), false);
  assert.equal(isEventEnded({ dates: { end: { dateTime: iso(-1) } } }, NOW), true);
  assert.equal(isEventEnded({ dates: { start: { dateTime: "nope" } } }, NOW), false);
  assert.equal(isEventEnded({}, NOW), false);
});
