import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.API_KEY ||= "test-key";

const { default: oditClient } = await import("../service/oditClient.service.js");
const { default: redisClient } = await import("../config/redis.js");
const { verifyTicket } = await import("../controllers/ticket.controller.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");

const RECEIPT_URL = "https://transactioninfo.ethiotelecom.et/receipt/DAB1C2D3E4";
let mongo;
let seq = 0;

// Answer receipt lookups from memory instead of calling the real service.
const answerReceiptsWith = (receipt) => {
  oditClient.defaults.adapter = async (config) => ({
    data: { ok: true, receipt },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
};

before(async () => {
  mongo = await startTestMongo();
});

after(async () => {
  redisClient.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all(
    [AdminProfile, GenericEvent, TicketModel, UserTicketModel].map((m) => m.deleteMany({})),
  );
});

const setUp = async (paymentMethods) => {
  const profile = await AdminProfile.create({
    userId: new mongoose.Types.ObjectId(),
    firstName: "Org",
    lastName: "Owner",
    phone: "0911000000",
    email: "org@example.com",
    organizationName: "Org Events",
    paymentMethods,
  });
  const event = await GenericEvent.create({
    adminId: profile._id,
    name: "Jazz",
    status: "published",
    links: { venues: { name: "Hall" } },
  });
  const tier = await TicketModel.create({
    eventId: event._id,
    name: "Regular",
    price: 300,
    totalQuantity: 10,
    availableQuantity: 8,
  });
  const buyerId = new mongoose.Types.ObjectId();
  const order = await UserTicketModel.create({
    userId: buyerId,
    ticketId: tier._id,
    orderNo: `ORD-${++seq}`,
    isVerified: false,
    quantity: 2,
    totalAmount: 600,
    status: "pending",
  });
  return { order, buyerId };
};

const verify = async ({ order, buyerId }, extra = {}, during = async () => {}) => {
  oditClient.defaults.adapter = async (config) => {
    await during();
    const receipt = { transactionStatus: "Completed", creditedPartyName: "Selam", settledAmount: 600, receiptNo: `RCPT-${++seq}`, ...extra };
    return { data: { ok: true, receipt }, status: 200, statusText: "OK", headers: {}, config };
  };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await verifyTicket({ params: { userTicketId: String(order._id) }, body: { receiptUrl: RECEIPT_URL }, user: { id: String(buyerId) } }, res);
  return { res, saved: await UserTicketModel.findById(order._id).lean() };
};
const ACCOUNT = [{ provider: "Telebirr", accountNumber: "0911223344", receiverName: "Selam" }];
const expire = async (order) => {
  await UserTicketModel.updateOne({ _id: order._id }, { status: "expired" });
  await TicketModel.updateOne({ _id: order.ticketId }, { $inc: { availableQuantity: order.quantity } });
};

test("a receipt older than the order is refused", async () => {
  const ctx = await setUp(ACCOUNT);
  const { res, saved } = await verify(ctx, { paymentDate: "2020-01-01 10:00:00" });
  assert.match(res.body.message, /before this order/);
  assert.equal(saved.status, "pending");
});

test("a hold that runs out during the check takes its seats again", async () => {
  const ctx = await setUp(ACCOUNT);
  const { saved } = await verify(ctx, {}, () => expire(ctx.order));
  assert.equal(saved.status, "paid");
  assert.equal((await TicketModel.findById(ctx.order.ticketId)).availableQuantity, 8);
});

test("and is refused if they sold in the meantime", async () => {
  const ctx = await setUp(ACCOUNT);
  const { res, saved } = await verify(ctx, {}, async () => {
    await expire(ctx.order);
    await TicketModel.updateOne({ _id: ctx.order.ticketId }, { availableQuantity: 0 });
  });
  assert.equal(res.statusCode, 409, res.body.message);
  assert.equal(saved.status, "expired");
  assert.equal((await TicketModel.findById(ctx.order.ticketId)).availableQuantity, 0);
});
