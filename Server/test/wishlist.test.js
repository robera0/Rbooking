import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

const { wishlistModel } = await import("../models/wishlist.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { addWishlist, getWishlist, removeWishlist } = await import("../controllers/wishlist.controller.js");
const { default: redisClient } = await import("../config/redis.js");

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(async () => {
  redisClient.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([wishlistModel, GenericEvent, TicketModel].map((m) => m.deleteMany({})));
});

const call = (handler, userId, body) =>
  new Promise((resolve, reject) => {
    let status = 200;
    const res = {
      status(c) { status = c; return this; },
      json(b) { resolve({ status, body: JSON.parse(JSON.stringify(b)) }); return this; },
    };
    handler({ user: { id: String(userId) }, body }, res, reject);
  });
const setup = async () => {
  const event = await GenericEvent.create({ adminId: new mongoose.Types.ObjectId(), name: "Jazz", status: "published", links: { venues: { name: "Hall" } } });
  const [a, b] = await Promise.all(["A", "B"].map((name) => TicketModel.create({ eventId: event._id, name, price: 1, totalQuantity: 1, availableQuantity: 1 })));
  return { userId: new mongoose.Types.ObjectId(), eventId: String(event._id), a: String(a._id), b: String(b._id) };
};
const items = async (userId) => (await call(getWishlist, userId)).body.wishlist.items;

test("a new user gets an empty list, not an error", async () => {
  const out = await call(getWishlist, new mongoose.Types.ObjectId());
  assert.equal(out.status, 200);
  assert.deepEqual(out.body.wishlist.items, []);
});

test("saving twice, even with another ticket type, keeps one entry", async () => {
  const s = await setup();
  await call(addWishlist, s.userId, { eventId: s.eventId, ticketId: s.a });
  await call(addWishlist, s.userId, { eventId: s.eventId, ticketId: s.b });
  assert.equal((await items(s.userId)).length, 1);
});

test("removing works from a screen showing a different ticket type", async () => {
  const s = await setup();
  await call(addWishlist, s.userId, { eventId: s.eventId, ticketId: s.a });
  await call(removeWishlist, s.userId, { eventId: s.eventId, ticketId: s.b });
  assert.equal((await items(s.userId)).length, 0);
});

test("an event with no ticket types can be saved", async () => {
  const s = await setup();
  await call(addWishlist, s.userId, { eventId: s.eventId });
  assert.equal((await items(s.userId)).length, 1);
});
