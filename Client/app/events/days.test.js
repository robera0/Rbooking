import test from "node:test";
import assert from "node:assert/strict";
import { chosenDay, datedEvents, dayNumber, splitByDay, weekStrip } from "./days.js";

const NOW = Date.parse("2026-12-25T12:00:00+03:00");
const event = (name, when, more = {}) => ({ _id: name, name, dates: { start: { dateTime: when }, ...more } });

test("the day is Addis Ababa's, not UTC's", () => {
  assert.equal(dayNumber(Date.parse("2026-12-25T23:30:00+03:00")), dayNumber(NOW));
  assert.equal(dayNumber(Date.parse("2026-12-26T00:30:00+03:00")), dayNumber(NOW) + 1);
});

test("the strip starts today and the first day with events is chosen", () => {
  const dated = datedEvents([event("b", "2026-12-29T18:00:00+03:00"), event("a", "2026-12-26T16:00:00+03:00")], NOW);
  const strip = weekStrip(dated, NOW);
  assert.equal(strip.days.length, 7);
  assert.equal(strip.days[0].day, dayNumber(NOW));
  assert.deepEqual(strip.days.map((item) => item.hasEvents), [false, true, false, false, true, false, false]);
  assert.equal(chosenDay(strip, null), dayNumber(NOW) + 1);
  assert.equal(chosenDay(strip, dayNumber(NOW) + 4), dayNumber(NOW) + 4);
  assert.equal(chosenDay(strip, dayNumber(NOW) + 2), dayNumber(NOW) + 1);
});

test("a chosen day shows its events, and what comes later", () => {
  const dated = datedEvents(
    [
      event("today", "2026-12-25T20:00:00+03:00"),
      event("later", "2027-01-09T14:00:00+03:00"),
      event("tba", "2026-12-20T14:00:00+03:00", { status: { code: "postponed" }, dateTBD: true }),
    ],
    NOW,
  );
  const { on, later } = splitByDay(dated, dayNumber(NOW));
  assert.deepEqual(on.map((e) => e.name), ["today"]);
  assert.equal(later[0].name, "later");
});

test("an event already running counts as today; over or cancelled ones are left out", () => {
  const running = event("running", "2026-12-24T22:00:00+03:00", { end: { dateTime: "2026-12-26T02:00:00+03:00" } });
  const over = event("over", "2026-12-20T18:00:00+03:00");
  const cancelled = { ...event("off", "2026-12-27T18:00:00+03:00"), status: "cancelled" };
  const dated = datedEvents([running, over, cancelled], NOW);
  assert.deepEqual(dated.map((item) => [item.event.name, item.day]), [["running", dayNumber(NOW)]]);
});

test("with nothing this week the strip starts at the first event", () => {
  const strip = weekStrip(datedEvents([event("far", "2027-02-01T18:00:00+03:00")], NOW), NOW);
  assert.equal(strip.days[0].day, dayNumber(Date.parse("2027-02-01T12:00:00+03:00")));
  assert.ok(strip.days[0].hasEvents);
});

test("no events at all leaves an empty week", () => {
  const strip = weekStrip([], NOW);
  assert.equal(strip.first, null);
  assert.equal(chosenDay(strip, null), null);
});
