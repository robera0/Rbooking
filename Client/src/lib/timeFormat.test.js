import test from "node:test";
import assert from "node:assert/strict";
import { clockLabel, clockRange, getTimeFormat, onTimeFormat, setTimeFormat } from "./timeFormat.js";

test("24-hour time is shown as it is saved", () => {
  assert.equal(clockLabel("19:00", "24"), "19:00");
  assert.equal(clockLabel("09:05:00", "24"), "09:05");
});

test("Ethiopian time counts from 6 in the morning and in the evening", () => {
  const cases = {
    "06:00": "12:00 morning",
    "07:00": "1:00 morning",
    "11:45": "5:45 morning",
    "12:00": "6:00 afternoon",
    "17:59": "11:59 afternoon",
    "18:00": "12:00 evening",
    "19:00": "1:00 evening",
    "23:30": "5:30 evening",
    "00:00": "6:00 night",
    "02:15": "8:15 night",
    "05:59": "11:59 night",
  };
  for (const [saved, shown] of Object.entries(cases)) assert.equal(clockLabel(saved, "et"), shown, saved);
});

test("every minute of the day has its own Ethiopian label", () => {
  const all = Array.from({ length: 1440 }, (_, i) =>
    clockLabel(`${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`, "et"));
  assert.equal(new Set(all).size, 1440);
});

test("a missing or broken time shows nothing", () => {
  for (const bad of ["", undefined, null, "soon", "25:00", "10:75"]) assert.equal(clockLabel(bad, "et"), "");
});

test("a range names the Ethiopian clock, so it cannot be misread", () => {
  assert.equal(clockRange("19:00:00", "23:00:00", { format: "et", zone: "GMT+3" }), "1:00 – 5:00 evening (Ethiopian time)");
  assert.equal(clockRange("19:00", "02:00", { format: "et" }), "1:00 evening – 8:00 night (Ethiopian time)");
  assert.equal(clockRange("19:00", "", { format: "et" }), "1:00 evening (Ethiopian time)");
  assert.equal(clockRange("19:00", "23:00", { format: "24", zone: "GMT+3" }), "19:00 – 23:00 (GMT+3)");
  assert.equal(clockRange("", "23:00", { format: "24" }), "");
});

test("the choice is 24-hour until changed, and listeners hear of a change", () => {
  let heard = 0;
  const stop = onTimeFormat(() => (heard += 1));
  assert.equal(getTimeFormat(), "24");
  setTimeFormat("et");
  assert.equal(getTimeFormat(), "et");
  setTimeFormat("nonsense");
  assert.equal(getTimeFormat(), "24");
  stop();
  setTimeFormat("et");
  assert.equal(heard, 2);
  setTimeFormat("24");
});
