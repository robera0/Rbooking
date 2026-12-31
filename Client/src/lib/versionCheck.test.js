import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bundleFromHtml,
  hasTypedInput,
  isStale,
  reloadIfStale,
  reloadedRecently,
  runningBundle,
} from "./versionCheck.js";

const html = (name) => `<html><script type="module" src="/assets/${name}.js"></script></html>`;
const doc = (name) => ({
  querySelectorAll: () => [{ getAttribute: () => `/assets/${name}.js` }],
});
const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
};
const respond = (text, ok = true) => async () => ({ ok, text: async () => text });

test("reads the script name from html and from the page", () => {
  assert.equal(bundleFromHtml(html("index-ABC123")), "/assets/index-ABC123.js");
  assert.equal(bundleFromHtml("<html></html>"), "");
  assert.equal(runningBundle(doc("index-ABC123")), "/assets/index-ABC123.js");
});

test("stale only when both are known and different", () => {
  assert.equal(isStale("/assets/index-A.js", "/assets/index-B.js"), true);
  assert.equal(isStale("/assets/index-A.js", "/assets/index-A.js"), false);
  assert.equal(isStale("", "/assets/index-B.js"), false);
  assert.equal(isStale("/assets/index-A.js", ""), false);
});

test("an old page reloads itself when the server has a newer version", async () => {
  let reloads = 0;
  const result = await reloadIfStale({
    fetcher: respond(html("index-NEW")),
    doc: doc("index-OLD"),
    storage: memory(),
    reload: () => reloads++,
  });
  assert.equal(result, true);
  assert.equal(reloads, 1);
});

test("an up-to-date page does nothing", async () => {
  let reloads = 0;
  const result = await reloadIfStale({
    fetcher: respond(html("index-SAME")),
    doc: doc("index-SAME"),
    storage: memory(),
    reload: () => reloads++,
  });
  assert.equal(result, false);
  assert.equal(reloads, 0);
});

test("it never reloads twice within a minute, so it cannot loop", async () => {
  const storage = memory();
  let reloads = 0;
  const options = { fetcher: respond(html("index-NEW")), doc: doc("index-OLD"), storage, reload: () => reloads++, now: 1_000_000 };
  await reloadIfStale(options);
  assert.equal(reloadedRecently(storage, 1_000_000 + 30_000), true);
  assert.equal(await reloadIfStale({ ...options, now: 1_000_000 + 30_000 }), false);
  assert.equal(reloads, 1);
  assert.equal(reloadedRecently(storage, 1_000_000 + 61_000), false);
});

test("network failures and bad responses are ignored", async () => {
  const base = { doc: doc("index-OLD"), storage: memory(), reload: () => assert.fail("must not reload") };
  assert.equal(await reloadIfStale({ ...base, fetcher: async () => { throw new Error("offline"); } }), false);
  assert.equal(await reloadIfStale({ ...base, fetcher: respond("", false) }), false);
});

test("dev pages without a hashed script are left alone", async () => {
  const devDoc = { querySelectorAll: () => [{ getAttribute: () => "/src/main.jsx" }] };
  assert.equal(await reloadIfStale({ doc: devDoc, storage: memory(), fetcher: respond(html("index-NEW")), reload: () => assert.fail("no") }), false);
});

test("typed text blocks the automatic reload; empty fields and boxes do not", () => {
  const page = (fields) => ({ querySelectorAll: () => fields });
  assert.equal(hasTypedInput(page([{ type: "tel", value: "0911" }])), true);
  assert.equal(hasTypedInput(page([{ type: "text", value: "  " }, { type: "checkbox", value: "on" }])), false);
  assert.equal(hasTypedInput(page([])), false);
});

test("the website's own script is found now that it is called main-", () => {
  const html = '<script type="module" crossorigin src="/assets/main-DczwRtHs.js"></script>';
  assert.equal(bundleFromHtml(html), "/assets/main-DczwRtHs.js");
  assert.equal(isStale("/assets/main-DczwRtHs.js", bundleFromHtml('<script src="/assets/main-BRyysth0.js">')), true);
});
