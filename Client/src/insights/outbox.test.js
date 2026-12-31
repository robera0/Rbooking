import test from "node:test";
import assert from "node:assert/strict";
import { buildBatches, MAX_BYTES, MAX_ITEMS } from "./outbox.js";

const header = { v: 1, visitId: "a", visitorId: "b", surface: "web" };

test("items carry how long ago they happened", () => {
  const [body] = buildBatches(header, [{ k: "view", page: "/", at: 1000 }], { now: 4000, activeMs: 2000 });
  const batch = JSON.parse(body);
  assert.equal(batch.items[0].t, 3000);
  assert.equal(batch.items[0].at, undefined);
  assert.equal(batch.activeMs, 2000);
});

test("batches stay inside the server's limits and active time is sent once", () => {
  const items = Array.from({ length: 450 }, () => ({ k: "click", page: "/", label: "x".repeat(40), at: 0 }));
  const bodies = buildBatches(header, items, { now: 1, activeMs: 500 });
  const batches = bodies.map((b) => JSON.parse(b));
  assert.ok(bodies.every((b) => new TextEncoder().encode(b).length <= MAX_BYTES));
  assert.ok(batches.every((b) => b.items.length <= MAX_ITEMS));
  assert.equal(batches.reduce((n, b) => n + b.items.length, 0), 450);
  assert.equal(batches.reduce((n, b) => n + b.activeMs, 0), 500);
});

test("nothing to say means nothing sent", () => {
  assert.deepEqual(buildBatches(header, [], { now: 0, activeMs: 0 }), []);
});
