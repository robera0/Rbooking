import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { getTicketsInfo } = await import("../controllers/ticket.controller.js");
const { default: TicketService } = await import("../service/ticket.service.js");
const { default: redisClient } = await import("../config/redis.js");
const { groupByTelebirr, withConfiguredNumbers } = await import("../service/salesStats.service.js");

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(async () => {
  redisClient.disconnect();
  await mongo.stop();
});

const oid = () => new mongoose.Types.ObjectId();
const read = async (ticket, user) => {
  const out = { status: 200 };
  const res = {
    status(c) { out.status = c; return this; },
    json(b) { out.body = b; return this; },
  };
  await getTicketsInfo({ user, params: { ticketId: String(ticket._id) } }, res);
  return out;
};

test("only the buyer or a super admin can read a ticket and its QR", async () => {
  const event = await GenericEvent.create({ adminId: oid(), name: "Jazz", status: "published", links: { venues: { name: "Hall" } } });
  const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 5, totalQuantity: 9, availableQuantity: 9 });
  const buyer = oid();
  const ticket = await UserTicketModel.create({ userId: buyer, ticketId: tier._id, orderNo: "ORD-a", isVerified: true, quantity: 1, totalAmount: 5, status: "paid" });

  assert.equal((await read(ticket, { id: String(buyer), role: "user" })).status, 200);
  assert.equal((await read(ticket, { id: String(oid()), role: "super_admin" })).status, 200);
  const stranger = await read(ticket, { id: String(oid()), role: "user" });
  assert.equal(stranger.status, 404);
  assert.equal(stranger.body.ticket, undefined);
});

test("door sales do not show up in the seller's own tickets", async () => {
  const seller = oid();
  const base = { userId: seller, ticketId: oid(), isVerified: true, quantity: 1, totalAmount: 5, status: "paid" };
  await UserTicketModel.create({ ...base, orderNo: "ORD-own" });
  await UserTicketModel.create({ ...base, orderNo: "ORD-door", channel: "door" });
  assert.deepEqual((await TicketService.find(seller)).map((t) => t.orderNo), ["ORD-own"]);
});

test("CBE accounts are labelled in the sales breakdown", () => {
  const rows = groupByTelebirr([{ quantity: 1, totalAmount: 5, paidTo: { accountNumber: "1000123457441", provider: "CBE" } }]);
  assert.equal(rows[0].provider, "CBE");
  const all = withConfiguredNumbers([], [{ provider: "CBE", accountNumber: "1000" }, { provider: "Telebirr", accountNumber: "0911" }]);
  assert.deepEqual(all.map((r) => r.provider ?? "Telebirr").sort(), ["CBE", "Telebirr"]);
});

test("the ticket carries its venue name", async () => {
  const event = await GenericEvent.create({ adminId: oid(), name: "V", status: "published", links: { venues: { name: "Alliance Hall" } } });
  const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 5, totalQuantity: 9, availableQuantity: 9 });
  const buyer = oid();
  const ticket = await UserTicketModel.create({ userId: buyer, ticketId: tier._id, orderNo: "ORD-venue", isVerified: true, quantity: 1, totalAmount: 5, status: "paid", qrCode: "x" });
  const out = await read(ticket, { id: String(buyer), role: "user" });
  const body = JSON.parse(JSON.stringify(out.body));
  assert.equal(body.ticket.ticketId.eventId.links.venues.name, "Alliance Hall");
});
