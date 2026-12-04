import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { updateTicketStatus } = await import("../controllers/ticket.controller.js");
const { eventHasEnded } = await import("../utils/eventEnded.js");
const { PEOPLE_IN } = await import("../utils/attendance.js");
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
  await Promise.all([UserTicketModel, TicketModel, GenericEvent].map((m) => m.deleteMany({})));
});

const oid = () => new mongoose.Types.ObjectId();
let seq = 0;
const setup = async (extra = {}) => {
  const event = await GenericEvent.create({ adminId: oid(), name: "Jazz", status: "published", links: { venues: { name: "Hall" } } });
  const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 5, totalQuantity: 10, availableQuantity: 8 });
  const order = await UserTicketModel.create({ userId: oid(), ticketId: tier._id, orderNo: `ORD-${++seq}`, isVerified: true, quantity: 2, totalAmount: 10, status: "paid", ...extra });
  return { tier, order };
};
const setStatus = async (order, status) => {
  const out = { status: 200 };
  const res = {
    status(c) { out.status = c; return this; },
    json(b) { out.body = b; return this; },
  };
  await updateTicketStatus({ user: { id: String(oid()), role: "super_admin" }, params: { ticketId: String(order._id) }, body: { status } }, res);
  return out;
};
const left = async (tier) => (await TicketModel.findById(tier._id)).availableQuantity;

test("cancelling returns the seats once, restoring takes them again", async () => {
  const { tier, order } = await setup();
  assert.equal((await setStatus(order, "cancelled")).status, 200);
  assert.equal(await left(tier), 10);
  await setStatus(order, "cancelled");
  assert.equal(await left(tier), 10);
  assert.equal((await setStatus(order, "paid")).status, 200);
  assert.equal(await left(tier), 8);
});

test("an order cannot be restored when the seats are gone", async () => {
  const { tier, order } = await setup({ status: "cancelled" });
  await TicketModel.updateOne({ _id: tier._id }, { availableQuantity: 1 });
  assert.equal((await setStatus(order, "paid")).status, 409);
  assert.equal(await left(tier), 1);
});

test("refunding after someone entered does not resell their seats", async () => {
  const { tier, order } = await setup({ checked: { checkedIn: true } });
  await setStatus(order, "refunded");
  assert.equal(await left(tier), 8);
});

test("an event is over after its end, or 8 hours after a start with no end", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const at = (h) => new Date(now + h * 3600000);
  assert.equal(eventHasEnded({ dates: { start: { dateTime: at(-20) }, end: { dateTime: at(1) } } }, now), false);
  assert.equal(eventHasEnded({ dates: { start: { dateTime: at(-3) }, end: { dateTime: at(-1) } } }, now), true);
  assert.equal(eventHasEnded({ dates: { start: { dateTime: at(-7) } } }, now), false);
  assert.equal(eventHasEnded({ dates: { start: { dateTime: at(-9) } } }, now), true);
  assert.equal(eventHasEnded({ dates: { dateTbd: true, start: { dateTime: at(-99) } } }, now), false);
  assert.equal(eventHasEnded({}, now), false);
});

test("attendance counts people, including a partly entered group", async () => {
  await setup({ checked: { checkedIn: true } });
  await setup({ quantity: 3, seatCheckIns: [{ seat: 1, at: new Date() }] });
  await setup();
  const [row] = await UserTicketModel.aggregate([{ $group: { _id: null, people: { $sum: PEOPLE_IN } } }]);
  assert.equal(row.people, 3);
});
