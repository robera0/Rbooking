import test from "node:test";
import assert from "node:assert/strict";
import { isUnreachable, syncTickets } from "./syncTickets.js";

const events = [{ _id: "p", status: "paid", quantity: 2 }, { _id: "w", status: "pending", quantity: 3 }];
const storeOf = (saved = null) => {
  const written = [];
  return { written, read: () => saved, write: (...args) => written.push(args) };
};
const server = (seats) => async (path) => (path.endsWith("/seats") ? seats() : { events });

test("seat codes are saved for paid group tickets only", async () => {
  const store = storeOf();
  const result = await syncTickets({ request: server(() => ({ seats: [{ seat: 1 }] })), store, email: "a", current: () => true });
  assert.deepEqual(result.seats, { p: [{ seat: 1 }] });
  assert.equal(store.written.length, 1);
});

test("a failed seat request keeps the codes saved before", async () => {
  const store = storeOf({ seats: { p: [{ seat: 9 }] } });
  const request = server(() => Promise.reject(new Error("offline")));
  const result = await syncTickets({ request, store, email: "a", current: () => true });
  assert.deepEqual(result.seats, { p: [{ seat: 9 }] });
});

test("nothing is saved for an account that has signed out meanwhile", async () => {
  const store = storeOf();
  const result = await syncTickets({ request: server(() => ({ seats: [] })), store, email: "a", current: () => false });
  assert.equal(result, null);
  assert.equal(store.written.length, 0);
});

test("only no answer or a server fault counts as offline", () => {
  assert.ok(isUnreachable({ status: 0 }));
  assert.ok(isUnreachable({ status: 503 }));
  assert.ok(!isUnreachable({ status: 401 }));
});
