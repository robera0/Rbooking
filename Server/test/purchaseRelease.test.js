import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.API_KEY ||= "test";
const { purchaseTicket } = await import("../controllers/ticket.controller.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { default: redisClient } = await import("../config/redis.js");
const { Event } = await import("../models/events.model.js");

// A published event with no date, so tickets for it are on sale.
const onSale = async () => {
  const { insertedId } = await Event.collection.insertOne({ status: "published" });
  return insertedId;
};

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(async () => {
  redisClient.disconnect();
  await mongo.stop();
});

const fakeRes = () => ({
  code: 0,
  body: null,
  status(code) {
    this.code = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("seats are returned when the order cannot be saved", async () => {
  const { insertedId } = await TicketModel.collection.insertOne({
    eventId: await onSale(),
    name: "VIP",
    price: 100,
    availableQuantity: 10,
  });
  mock.method(UserTicketModel, "create", async () => {
    throw new Error("disk full: secret detail");
  });
  const res = fakeRes();

  await purchaseTicket(
    {
      user: { id: String(new mongoose.Types.ObjectId()) },
      params: { ticketId: String(insertedId) },
      body: { quantity: 3 },
    },
    res,
  );

  mock.restoreAll();
  const tier = await TicketModel.findById(insertedId).lean();
  assert.equal(tier.availableQuantity, 10);
  assert.equal(res.code, 500);
  assert.doesNotMatch(res.body.message, /secret detail/);
});

test("seats are not returned twice when the order was saved but the reply was lost", async () => {
  const { insertedId } = await TicketModel.collection.insertOne({
    eventId: await onSale(),
    name: "Regular",
    price: 100,
    availableQuantity: 10,
  });
  const realCreate = UserTicketModel.create.bind(UserTicketModel);
  mock.method(UserTicketModel, "create", async (doc) => {
    await realCreate(doc);
    throw new Error("connection lost");
  });

  await purchaseTicket(
    {
      user: { id: String(new mongoose.Types.ObjectId()) },
      params: { ticketId: String(insertedId) },
      body: { quantity: 3 },
    },
    fakeRes(),
  );

  mock.restoreAll();
  const tier = await TicketModel.findById(insertedId).lean();
  assert.equal(tier.availableQuantity, 10);
  assert.equal(await UserTicketModel.countDocuments({ ticketId: insertedId }), 0);
});
