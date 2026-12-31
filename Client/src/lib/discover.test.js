import test from "node:test";
import assert from "node:assert/strict";
import { addisToday, eventDay, groupEvents, matchesFilter } from "./discover.js";

const FRIDAY = "2026-12-11";
const ev = (id, day, extra = {}) => ({
  _id: id,
  dates: { start: { localDate: day } },
  priceRanges: [{ min: 300 }],
  ...extra,
});
const nobodySoldOut = () => false;
const ids = (sections) =>
  sections.map((s) => [s.key, s.events.map((e) => e._id)]);

test("the event day is read in Addis time", () => {
  assert.equal(
    eventDay({ dates: { start: { dateTime: "2026-12-11T22:30:00Z" } } }),
    "2026-12-12",
  );
  assert.equal(eventDay(ev("a", "2026-12-19")), "2026-12-19");
  assert.equal(eventDay({}), "");
});

test("today is the date in Addis", () => {
  assert.equal(addisToday(Date.parse("2026-12-11T21:30:00Z")), "2026-12-12");
});

test("this weekend comes first, everything else is one list by date", () => {
  const events = [
    ev("later", "2026-12-26"),
    ev("next", "2026-12-19"),
    ev("sunday", "2026-12-13"),
    ev("today", FRIDAY),
    ev("monday", "2026-12-14"),
  ];
  assert.deepEqual(ids(groupEvents(events, FRIDAY, nobodySoldOut)), [
    ["weekend", ["today", "sunday"]],
    ["more", ["monday", "next", "later"]],
  ]);
});

test("early in the week, days before Friday are in the main list", () => {
  const events = [ev("tue", "2026-12-08"), ev("sat", "2026-12-12")];
  assert.deepEqual(ids(groupEvents(events, "2026-12-07", nobodySoldOut)), [
    ["weekend", ["sat"]],
    ["more", ["tue"]],
  ]);
});

test("sold out and finished events end the main list, newest first", () => {
  const events = [
    ev("old", "2026-11-28"),
    ev("open", FRIDAY),
    ev("recent", "2026-12-08"),
    ev("far", "2026-12-26"),
  ];
  const soldOut = (e) => e._id === "old" || e._id === "recent";
  assert.deepEqual(ids(groupEvents(events, FRIDAY, soldOut)), [
    ["weekend", ["open"]],
    ["more", ["far", "recent", "old"]],
  ]);
});

test("the main list is called All events when nothing is on this weekend", () => {
  const [only] = groupEvents([ev("far", "2026-12-26")], FRIDAY, nobodySoldOut);
  assert.equal(only.title, "All events");
  const both = groupEvents([ev("now", FRIDAY), ev("far", "2026-12-26")], FRIDAY, nobodySoldOut);
  assert.equal(both[1].title, "More events");
});

test("an event that started earlier and is still on counts as this weekend", () => {
  assert.deepEqual(ids(groupEvents([ev("on", "2026-12-10")], FRIDAY, nobodySoldOut)), [
    ["weekend", ["on"]],
  ]);
});

test("a postponed event with no new date is not shown as this weekend", () => {
  const tbd = { _id: "tbd", dates: { start: { localDate: "2026-12-12" }, status: { code: "postponed" }, dateTbd: true } };
  const undated = { _id: "undated" };
  const [section] = groupEvents([tbd, undated], FRIDAY, nobodySoldOut);
  assert.equal(section.key, "more");
  assert.equal(section.events.length, 2);
});

test("quick filters pick the right days", () => {
  assert.equal(matchesFilter("today", ev("a", FRIDAY), FRIDAY), true);
  assert.equal(matchesFilter("today", ev("a", "2026-12-12"), FRIDAY), false);
  assert.equal(matchesFilter("weekend", ev("a", "2026-12-13"), FRIDAY), true);
  assert.equal(matchesFilter("weekend", ev("a", "2026-12-08"), FRIDAY), false);
  assert.equal(matchesFilter("all", ev("a", "2020-01-01"), FRIDAY), true);
});

test("the price filter keeps free and cheap events only", () => {
  assert.equal(matchesFilter("cheap", ev("a", FRIDAY), FRIDAY), true);
  assert.equal(matchesFilter("cheap", ev("a", FRIDAY, { priceRanges: [{ min: 0 }] }), FRIDAY), true);
  assert.equal(matchesFilter("cheap", ev("a", FRIDAY, { priceRanges: [{ min: 900 }] }), FRIDAY), false);
  assert.equal(matchesFilter("cheap", ev("a", FRIDAY, { priceRanges: [] }), FRIDAY), false);
});
