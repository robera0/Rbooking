import test from "node:test";
import assert from "node:assert/strict";
import { createTicketStore } from "./ticketStore.js";

const storageOf = (full = false) => {
  const items = new Map();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new Error("quota");
      items.set(key, value);
    },
    removeItem: (key) => items.delete(key),
  };
};
const orders = [{ _id: "p", status: "paid", qrCode: "data:1" }, { _id: "w", status: "pending" }];

test("only paid tickets are kept, with when", () => {
  const store = createTicketStore(storageOf(), () => 1000);
  store.write("a@x.test", orders, { p: [{ seat: 1 }], w: [{ seat: 1 }] });
  const saved = store.read("a@x.test");
  assert.equal(saved.savedAt, 1000);
  assert.deepEqual(saved.orders.map((order) => order._id), ["p"]);
  assert.deepEqual(Object.keys(saved.seats), ["p"]);
});

test("another account never sees them", () => {
  const store = createTicketStore(storageOf());
  store.write("a@x.test", orders);
  assert.equal(store.read("b@x.test"), null);
  assert.equal(store.read(""), null);
  assert.equal(store.read(undefined), null);
});

test("sign-out removes them", () => {
  const storage = storageOf();
  const store = createTicketStore(storage);
  store.write("a@x.test", orders);
  store.clear();
  assert.equal(storage.items.size, 0);
});

test("a broken or full store is no tickets, not a crash", () => {
  const broken = storageOf();
  broken.items.set("paysso-tickets", "{oops");
  assert.equal(createTicketStore(broken).read("a@x.test"), null);
  const full = createTicketStore(storageOf(true));
  full.write("a@x.test", orders);
  assert.equal(full.read("a@x.test"), null);
});
