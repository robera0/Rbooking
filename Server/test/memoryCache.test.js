import { test } from "node:test";
import assert from "node:assert/strict";
import { createMemoryCache } from "../utils/memoryCache.js";

const clock = () => {
  let t = 0;
  return { now: () => t, pass: (seconds) => (t += seconds * 1000) };
};

test("public event lists are kept briefly, however long was asked for", async () => {
  const time = clock();
  const cache = createMemoryCache({ now: time.now });
  await cache.setex("paysso:event:list:{}", 300, "[1]");
  time.pass(14);
  assert.equal(await cache.get("paysso:event:list:{}"), "[1]");
  time.pass(2);
  assert.equal(await cache.get("paysso:event:list:{}"), null);
});

test("anything personal or order-related is never kept", async () => {
  const cache = createMemoryCache();
  await cache.setex("paysso:user:ticket:list:1", 300, "x");
  await cache.setex("paysso:event:single:1:2", 300, "x");
  await cache.pipeline().set("paysso:user:ticket:info:1", "x").expire("paysso:user:ticket:info:1", 60).exec();
  assert.equal(await cache.get("paysso:user:ticket:list:1"), null);
  assert.equal(await cache.get("paysso:event:single:1:2"), null);
  assert.equal(await cache.get("paysso:user:ticket:info:1"), null);
});

test("clearing by pattern removes the lists", async () => {
  const cache = createMemoryCache();
  await cache.setex("paysso:events:featured", 60, "a");
  const [cursor, keys] = await cache.scan("0", "MATCH", "paysso:events:*", "COUNT", 200);
  assert.equal(cursor, "0");
  assert.deepEqual(keys, ["paysso:events:featured"]);
  await cache.del(keys);
  assert.equal(await cache.get("paysso:events:featured"), null);
});

test("made-up search addresses cannot fill the memory", async () => {
  const cache = createMemoryCache({ maxEntries: 3 });
  for (let i = 0; i < 10; i++) await cache.setex(`paysso:event:list:${i}`, 60, "x");
  const [, keys] = await cache.scan("0", "MATCH", "paysso:*");
  assert.equal(keys.length, 3);
});
