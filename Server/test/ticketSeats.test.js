import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { checkInSeat, makeSeatToken, parseSeatToken, seatQrs } = await import("../service/ticketSeats.service.js");
const { scanTicket, getTicketSeats } = await import("../controllers/ticket.controller.js");
const { default: redisClient } = await import("../config/redis.js");

test("seat tokens round-trip and cannot be forged", () => {
  const token = makeSeatToken("ORD-abc_-123", 2);
  assert.deepEqual(parseSeatToken(token), { orderNo: "ORD-abc_-123", seat: 2 });
  assert.equal(parseSeatToken(token.replace(".2.", ".3.")), null);
  assert.equal(parseSeatToken("ORD-abc.1." + "0".repeat(20)), null);
  assert.equal(parseSeatToken("ORD-abc"), null);
  assert.equal(parseSeatToken(undefined), null);
});

describe("separate entry (database)", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
  });
  after(async () => {
    redisClient.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([UserTicketModel, TicketModel, GenericEvent, AdminProfile].map((m) => m.deleteMany({})));
  });

  const oid = () => new mongoose.Types.ObjectId();
  let seq = 0;
  const setup = async (quantity = 2, status = "paid") => {
    const staff = oid();
    const profile = await AdminProfile.create({ userId: staff, firstName: "O", lastName: "W", phone: "0911", email: `s${++seq}@example.com`, organizationName: "Org" });
    const event = await GenericEvent.create({ adminId: profile._id, name: "Jazz", status: "published", links: { venues: { name: "Hall" } } });
    const tier = await TicketModel.create({ eventId: event._id, name: "Regular", price: 500, totalQuantity: 10, availableQuantity: 8 });
    const order = await UserTicketModel.create({ userId: oid(), ticketId: tier._id, orderNo: `ORD-${++seq}`, isVerified: status === "paid", quantity, totalAmount: 500 * quantity, status });
    return { staff, order };
  };
  const call = async (handler, req) => {
    const out = { status: 200 };
    const res = {
      status(c) { out.status = c; return this; },
      json(b) { out.body = b; return this; },
    };
    await new Promise((resolve, reject) => {
      res.json = (b) => { out.body = b; resolve(); return res; };
      handler(req, res, reject);
    });
    return out;
  };
  const scan = (staff, token, order) =>
    call(scanTicket, { user: { id: String(staff), role: "admin" }, body: { userTicketId: String(order._id), token } });
  const fresh = (order) => UserTicketModel.findById(order._id).lean();

  test("each person enters once; the order completes when all are in", async () => {
    const { staff, order } = await setup(2);
    const first = await scan(staff, makeSeatToken(order.orderNo, 1), order);
    assert.equal(first.status, 200);
    assert.match(first.body.message, /1 of 2/);
    assert.equal(first.body.userTicket.quantity, 1);
    assert.equal((await fresh(order)).checked.checkedIn, false);
    assert.equal((await scan(staff, makeSeatToken(order.orderNo, 1), order)).status, 409);
    assert.equal((await scan(staff, makeSeatToken(order.orderNo, 2), order)).status, 200);
    assert.equal((await fresh(order)).checked.checkedIn, true);
  });

  test("the order QR still admits the whole group at once, and blocks seat QRs after", async () => {
    const { staff, order } = await setup(3);
    const group = await scan(staff, order.orderNo, order);
    assert.equal(group.status, 200);
    assert.equal(group.body.message, "Checked in");
    assert.equal(group.body.userTicket.quantity, 3);
    assert.equal((await scan(staff, makeSeatToken(order.orderNo, 2), order)).status, 409);
    assert.equal((await scan(staff, order.orderNo, order)).status, 409);
  });

  test("after one entered separately, the order QR admits only the rest", async () => {
    const { staff, order } = await setup(3);
    await scan(staff, makeSeatToken(order.orderNo, 2), order);
    const group = await scan(staff, order.orderNo, order);
    assert.match(group.body.message, /Admit 2 only/);
    assert.equal(group.body.userTicket.quantity, 2);
  });

  test("a single ticket scans exactly as before", async () => {
    const { staff, order } = await setup(1);
    const out = await scan(staff, order.orderNo, order);
    assert.equal(out.body.message, "Checked in");
    assert.equal(out.body.userTicket.quantity, 1);
    assert.equal((await fresh(order)).seatCheckIns, undefined);
  });

  test("seat numbers beyond the order, and unpaid orders, are refused", async () => {
    const { staff, order } = await setup(2);
    assert.equal((await scan(staff, makeSeatToken(order.orderNo, 3), order)).status, 404);
    const unpaid = await setup(2, "pending");
    assert.equal((await scan(unpaid.staff, makeSeatToken(unpaid.order.orderNo, 1), unpaid.order)).status, 403);
  });

  test("another organizer cannot check a seat in", async () => {
    const a = await setup(2);
    const b = await setup(2);
    const out = await scan(b.staff, makeSeatToken(a.order.orderNo, 1), a.order);
    assert.equal(out.status, 403);
    assert.equal((await fresh(a.order)).seatCheckIns, undefined);
  });

  test("two scanners on one seat let only one in", async () => {
    const { staff, order } = await setup(2);
    const results = await Promise.all([1, 2].map(() => checkInSeat({ orderNo: order.orderNo, seat: 1 }, staff)));
    assert.deepEqual(results.map((r) => r.result).sort(), ["ok", "used"]);
  });

  test("only the buyer gets the seat QRs", async () => {
    const { order } = await setup(2);
    const mine = await call(getTicketSeats, { user: { id: String(order.userId) }, params: { ticketId: String(order._id) } });
    assert.equal(mine.body.seats.length, 2);
    assert.ok(mine.body.seats[0].qrCode.startsWith("data:image/png"));
    const other = await call(getTicketSeats, { user: { id: String(oid()) }, params: { ticketId: String(order._id) } });
    assert.equal(other.status, 404);
    assert.equal((await seatQrs(order)).every((s) => !s.used), true);
  });
});
