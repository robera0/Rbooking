import test from "node:test";
import assert from "node:assert/strict";
import { createSessionStorage, emptySession, inMode, parseSession, signedIn, signedOut, tokensOf } from "./sessionModel.js";

const answer = (token) => ({ token, me: { name: "A", email: `${token}@x.test` }, paymentMode: "in_app", siteUrl: "https://paysso.et" });

const memory = () => {
  const items = new Map();
  return {
    items,
    get: async (key) => items.get(key) ?? null,
    set: async (key, value) => void items.set(key, value),
    remove: async (key) => void items.delete(key),
  };
};

test("one person can be signed in twice, with two tokens", () => {
  const both = signedIn(signedIn(emptySession(), "buyer", answer("b")), "organizer", answer("o"));
  assert.deepEqual(tokensOf(both), { token: "b", organizerToken: "o" });
});

test("signing in or out makes a new session", () => {
  const before = emptySession();
  const after = signedIn(before, "buyer", answer("b"));
  assert.equal(before.buyer, null);
  assert.notEqual(before, after);
});

test("the organizer screens need an organizer", () => {
  assert.equal(inMode(emptySession(), "organizer").mode, "buyer");
  const organizer = inMode(signedIn(emptySession(), "organizer", answer("o")), "organizer");
  assert.equal(organizer.mode, "organizer");
  assert.equal(signedOut(organizer, "organizer").mode, "buyer");
  assert.equal(signedOut(organizer, "buyer").mode, "organizer");
});

test("a broken or missing save is nobody signed in", () => {
  assert.deepEqual(parseSession("{oops"), emptySession());
  assert.deepEqual(parseSession(null), emptySession());
  assert.equal(parseSession('{"buyer":{"token":1},"mode":"organizer"}').buyer, null);
});

test("saved, read back, and removed once nobody is signed in", async () => {
  const backend = memory();
  const storage = createSessionStorage(backend);
  const session = signedIn(emptySession(), "buyer", answer("b"));
  await storage.save(session);
  assert.deepEqual(await storage.load(), session);
  await storage.save(signedOut(session, "buyer"));
  assert.equal(backend.items.size, 0);
});

test("storage that fails to read starts signed out", async () => {
  const storage = createSessionStorage({ get: async () => Promise.reject(new Error("locked")) });
  assert.deepEqual(await storage.load(), emptySession());
});
