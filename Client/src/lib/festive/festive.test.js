import { test } from "node:test";
import assert from "node:assert/strict";
import { isFestive } from "./season.js";
import { cornerDrop, hangBulbs, settle, thinner, DEEPEST } from "./shapes.js";

test("the decorations end by themselves after January 8 in Addis Ababa", () => {
  assert.equal(isFestive(new Date("2026-12-24T09:00:00Z")), true);
  assert.equal(isFestive(new Date("2027-01-08T20:59:00Z")), true);
  assert.equal(isFestive(new Date("2027-01-08T21:00:00Z")), false);
  assert.equal(isFestive(new Date("2027-12-24T09:00:00Z")), false);
});

test("settled snow has a limit, is thin at the ends, and leaves its input alone", () => {
  const bare = new Array(60).fill(0);
  let drift = bare;
  for (let round = 0; round < 400; round += 1) for (let at = 0; at < 60; at += 3) drift = settle(drift, at, 2);
  assert.ok(Math.max(...drift) <= DEEPEST);
  assert.ok(Math.max(...drift) > 5);
  assert.equal(drift[0], 0);
  assert.equal(drift[59], 0);
  assert.ok(bare.every((depth) => depth === 0));
});

test("the outline drops only at the rounded corners", () => {
  assert.equal(cornerDrop(0, 300, 24), 24);
  assert.equal(cornerDrop(150, 300, 24), 0);
  assert.equal(cornerDrop(300, 300, 24), 24);
  assert.equal(cornerDrop(0, 300, 0), 0);
});

test("bulbs hang inside the width at any size", () => {
  for (const width of [320, 390, 1536]) {
    const { bulbs, wire } = hangBulbs(width);
    assert.ok(bulbs.length >= 15);
    assert.ok(bulbs.every(({ x, y }) => x > 0 && x < width && y >= 0 && y <= 20));
    assert.match(wire, /^M0 0 Q/);
  }
});

test("a slow phone gets less snow, then none", () => {
  assert.equal(thinner(40, 0.016), 40);
  assert.equal(thinner(40, 0.05), 20);
  assert.equal(thinner(12, 0.05), 0);
});
