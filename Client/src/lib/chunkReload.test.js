import { test } from "node:test";
import assert from "node:assert/strict";
import { loadWithoutReload, reloadOnMissingPageFile, shouldReloadForMissingFile } from "./chunkReload.js";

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

const failure = (message) => new Error(message);
const fakeWindow = () => {
  const target = new EventTarget();
  let reloads = 0;
  target.sessionStorage = memory();
  target.location = { reload: () => { reloads += 1; } };
  const fail = (error) => {
    const event = new Event("vite:preloadError", { cancelable: true });
    event.payload = error;
    target.dispatchEvent(event);
  };
  return { target, fail, reloads: () => reloads };
};

test("the counting script failing to load never reloads the page", async () => {
  const win = fakeWindow();
  reloadOnMissingPageFile(win.target);
  win.fail(failure("Failed to fetch dynamically imported module: https://paysso.et/assets/visit-notes-Ab1.js"));
  win.fail(failure("Unable to preload CSS for /assets/visit-notes-Ab1.css"));
  await assert.rejects(loadWithoutReload(async () => {
    // Safari does not say which file it was.
    win.fail(failure("Importing a module script failed."));
    throw failure("Importing a module script failed.");
  }));
  assert.equal(win.reloads(), 0);
});

test("a real page file that is missing still reloads, also while counting loads", async () => {
  const win = fakeWindow();
  reloadOnMissingPageFile(win.target);
  await loadWithoutReload(async () => {
    win.fail(failure("Failed to fetch dynamically imported module: https://paysso.et/assets/EventInfo-Ab1.js"));
  });
  assert.equal(win.reloads(), 1);
  const later = fakeWindow();
  reloadOnMissingPageFile(later.target);
  later.fail(failure("Importing a module script failed."));
  assert.equal(later.reloads(), 1);
});
