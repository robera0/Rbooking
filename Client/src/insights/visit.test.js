import test from "node:test";
import assert from "node:assert/strict";
import { deviceFrom, loadVisit, memoryStore, newId } from "./visit.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("a visit ends after 30 quiet minutes, the visitor stays", () => {
  const store = memoryStore(null);
  const first = loadVisit(store, 0, { channel: "google" });
  assert.match(first.visitId, UUID);
  assert.ok(first.isNew);
  const same = loadVisit(store, 10 * 60000, { channel: "direct" });
  assert.equal(same.visitId, first.visitId);
  assert.equal(same.source.channel, "google");
  const later = loadVisit(store, 50 * 60000, { channel: "direct" });
  assert.notEqual(later.visitId, first.visitId);
  assert.equal(later.visitorId, first.visitorId);
  assert.ok(!later.isNew);
});

test("blocked storage falls back to memory", () => {
  const blocked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => { throw new Error("no"); } };
  const store = memoryStore(blocked);
  store.setItem("k", "v");
  assert.equal(store.getItem("k"), "v");
  assert.match(newId(), UUID);
});

test("the device is described without anything identifying", () => {
  const phone = deviceFrom({ agent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit Chrome/120 Mobile Safari", width: 393, language: "am-ET", connection: "4g" });
  assert.deepEqual(phone, { type: "phone", os: "Android", browser: "Chrome", screen: 400, language: "am-ET", connection: "4g" });
  assert.equal(deviceFrom({ agent: "Mozilla/5.0 (iPad; CPU OS 17) Safari", width: 800 }).type, "tablet");
  assert.equal(deviceFrom({ agent: "Mozilla/5.0 (Macintosh) Firefox/120", width: 1400 }).type, "computer");
});
