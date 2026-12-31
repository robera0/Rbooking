import test from "node:test";
import assert from "node:assert/strict";
import { bySection, hoursOn, openNights, tonight } from "./clubFormat.js";

test("tonight lasts until the morning in Addis", () => {
  assert.equal(tonight(Date.parse("2026-12-11T00:00:00Z")), "2026-12-10");
  assert.equal(tonight(Date.parse("2026-12-11T06:00:00Z")), "2026-12-11");
});

test("closed days are skipped", () => {
  const now = Date.parse("2026-12-10T12:00:00Z"); // a Thursday
  assert.deepEqual(openNights([{ day: 5, isOpen: false }], 3, now), ["2026-12-10", "2026-12-12", "2026-12-13"]);
});

test("hours and sections", () => {
  assert.equal(hoursOn([{ day: 4, opensAt: "21:00", closesAt: "04:00" }], "2026-12-10"), "21:00 – 04:00");
  assert.equal(hoursOn([], "2026-12-10"), "");
  const groups = bySection([{ section: "VIP", name: "1" }, { section: "Bar", name: "2" }, { section: "VIP", name: "3" }]);
  assert.deepEqual(groups.map((g) => [g.section, g.tables.length]), [["VIP", 2], ["Bar", 1]]);
});
