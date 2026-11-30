import { test } from "node:test";
import assert from "node:assert/strict";
import { canOrderExtras } from "./extrasEligibility.js";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const iso = (offsetMs) => new Date(NOW + offsetMs).toISOString();
const HOUR = 3_600_000;

const upcoming = {
  status: "published",
  dates: { start: { dateTime: iso(HOUR) }, end: { dateTime: iso(2 * HOUR) } },
};

test("no event", () => {
  assert.equal(canOrderExtras(undefined, NOW), false);
  assert.equal(canOrderExtras(null, NOW), false);
});

test("soft-deleted event", () => {
  assert.equal(canOrderExtras({ ...upcoming, deletedAt: iso(-HOUR) }, NOW), false);
});

test("cancelled and archived events", () => {
  assert.equal(canOrderExtras({ ...upcoming, status: "cancelled" }, NOW), false);
  assert.equal(canOrderExtras({ ...upcoming, status: "archived" }, NOW), false);
});

test("ended by end time", () => {
  const event = {
    status: "published",
    dates: { start: { dateTime: iso(-3 * HOUR) }, end: { dateTime: iso(-HOUR) } },
  };
  assert.equal(canOrderExtras(event, NOW), false);
});

test("end time in the future wins over a past start", () => {
  const event = {
    status: "published",
    dates: { start: { dateTime: iso(-HOUR) }, end: { dateTime: iso(HOUR) } },
  };
  assert.equal(canOrderExtras(event, NOW), true);
});

test("ended by start time when there is no end date", () => {
  const past = { status: "published", dates: { start: { dateTime: iso(-HOUR) } } };
  assert.equal(canOrderExtras(past, NOW), false);
});

test("upcoming event, with and without an end date", () => {
  assert.equal(canOrderExtras(upcoming, NOW), true);
  const noEnd = { status: "published", dates: { start: { dateTime: iso(HOUR) } } };
  assert.equal(canOrderExtras(noEnd, NOW), true);
});

test("draft with no dates at all is allowed", () => {
  assert.equal(canOrderExtras({ status: "draft" }, NOW), true);
  assert.equal(canOrderExtras({ status: "draft", dates: {} }, NOW), true);
});

test("invalid date string does not block ordering", () => {
  const event = { status: "published", dates: { start: { dateTime: "not-a-date" } } };
  assert.equal(canOrderExtras(event, NOW), true);
});

test("boundary: an event ending exactly now is still open, one millisecond later it is not", () => {
  const at = (ms) => ({ status: "published", dates: { end: { dateTime: ms } } });
  assert.equal(canOrderExtras(at(iso(0)), NOW), true);
  assert.equal(canOrderExtras(at(iso(-1)), NOW), false);
  assert.equal(canOrderExtras(at(iso(0)), NOW + 1), false);
});

test("defaults `now` to the current time", () => {
  assert.equal(canOrderExtras({ status: "published", dates: { end: { dateTime: new Date(Date.now() + HOUR) } } }), true);
  assert.equal(canOrderExtras({ status: "published", dates: { end: { dateTime: new Date(Date.now() - HOUR) } } }), false);
});
