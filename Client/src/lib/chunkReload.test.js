import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldReloadForMissingFile } from "./chunkReload.js";

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
};

test("reloads the first time a page file is missing", () => {
  assert.equal(shouldReloadForMissingFile(memory(), 100_000), true);
});

test("does not reload again straight away, so it can never loop", () => {
  const storage = memory();
  shouldReloadForMissingFile(storage, 100_000);
  assert.equal(shouldReloadForMissingFile(storage, 105_000), false);
});

test("reloads again for a later deploy", () => {
  const storage = memory();
  shouldReloadForMissingFile(storage, 100_000);
  assert.equal(shouldReloadForMissingFile(storage, 200_000), true);
});

test("does not reload when the browser blocks storage", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => {} };
  assert.equal(shouldReloadForMissingFile(blocked, 100_000), false);
});
