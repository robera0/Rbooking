import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { gateProblem, salesProblem } from "../utils/eventAccess.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";
process.env.API_KEY ||= "test-odit-key";

const { purchaseTicket, scanTicket } = await import("../controllers/ticket.controller.js");
const { scanAnyTicket } = await import("../service/superAdminScan.service.js");
const { default: redisClient } = await import("../config/redis.js");
await import("../models/comment.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");

const HOUR = 3600e3;
const at = (hours) => ({ dateTime: new Date(Date.now() + hours * HOUR) });
const OWNER = new mongoose.Types.ObjectId();
let mongo;
let seq = 0;
before(async () => { mongo = await startTestMongo(); });
after(async () => { redisClient.disconnect?.(); await mongo.stop(); });

const setup = async (status, dates) => {
  const event = await GenericEvent.create({ adminId: OWNER, name: "E", status, links: { venues: { name: "Hall" } }, dates });
  const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 100, totalQuantity: 10, availableQuantity: 10 });
  const order = await UserTicketModel.create({ userId: new mongoose.Types.ObjectId(), ticketId: tier._id, orderNo: `ORD-${++seq}`, quantity: 1, totalAmount: 100, status: "paid", isVerified: true, expiresAt: new Date(Date.now() + HOUR) });
  return { event, tier, order };
};
const call = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { resolve({ code: this.code, body }); return this; } };
    handler(req, res, reject);
  });
const scan = (order) => call(scanTicket, { user: { id: String(OWNER), role: "admin" }, body: { userTicketId: String(order._id), token: order.orderNo } });
const buy = (tier) => call(purchaseTicket, { user: { id: String(new mongoose.Types.ObjectId()) }, params: { ticketId: String(tier._id) }, body: { quantity: 1 } });

test("the rules", () => {
  const event = { status: "published", dates: { start: at(-10), end: at(-1) } };
  assert.match(salesProblem(event), /passed/);
  assert.equal(gateProblem(event, Date.now(), 3), "");
  assert.match(gateProblem(event, Date.now(), 0), /passed/);
  assert.equal(gateProblem({ dates: { start: at(-90), dateTbd: true } }), "");
  assert.match(salesProblem({ status: "cancelled" }), /cancelled/);
  assert.match(salesProblem({ status: "draft" }), /not on sale/);
});

for (const [label, status, dates, message] of [
  ["a passed", "published", { start: at(-48), end: at(-40) }, /already passed/],
  ["a cancelled", "cancelled", { start: at(48), end: at(50) }, /cancelled/],
]) {
  test(`${label} event sells nothing and lets nobody in`, async () => {
    const { tier, order } = await setup(status, dates);
    const bought = await buy(tier);
    assert.equal(bought.code, 409);
    assert.match(bought.body.message, message);
    assert.equal((await TicketModel.findById(tier._id)).availableQuantity, 10);
    const scanned = await scan(order);
    assert.equal(scanned.code, 409);
    assert.match(scanned.body.message, message);
    await assert.rejects(scanAnyTicket(order.orderNo, OWNER), message);
    assert.equal((await UserTicketModel.findById(order._id)).checked.checkedIn, false);
  });
}

test("a ticket bought before a postponement still gets in", async () => {
  const { order } = await setup("published", { start: at(72), end: at(75), status: { code: "postponed" }, postponedFrom: at(-72) });
  assert.equal((await scan(order)).code, 200);
});
