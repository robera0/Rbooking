import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";
process.env.API_KEY ||= "x";

const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { ProfileModel } = await import("../models/profile.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { scanTicket } = await import("../controllers/ticket.controller.js");
const { scanAnyTicket } = await import("../service/superAdminScan.service.js");
const { sellAtDoor } = await import("../service/doorSale.service.js");
const { default: redisClient } = await import("../config/redis.js");

describe("what gate staff see", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
  });
  after(async () => {
    redisClient.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([UserTicketModel, TicketModel, GenericEvent, ProfileModel, AdminProfile].map((m) => m.deleteMany({})));
  });

  const oid = () => new mongoose.Types.ObjectId();
  const setup = async () => {
    const staff = oid();
    const profile = await AdminProfile.create({ userId: staff, firstName: "O", lastName: "W", phone: "0911", email: "d@example.com", organizationName: "Org", paymentMethods: [{ provider: "Telebirr", accountNumber: "0911", receiverName: "Selam" }] });
    const event = await GenericEvent.create({ adminId: profile._id, name: "Jazz", status: "published", links: { venues: { name: "Hall" } } });
    const tier = await TicketModel.create({ eventId: event._id, name: "VIP", price: 500, totalQuantity: 20, availableQuantity: 20 });
    const buyer = oid();
    await ProfileModel.create({ userId: buyer, fullName: "Abel Kebede", username: "abel" });
    await UserTicketModel.create({ userId: buyer, ticketId: tier._id, orderNo: "ORD-1", quantity: 2, totalAmount: 1000, isVerified: true, status: "paid" });
    return { staff, tier };
  };
  const scan = (staff) =>
    new Promise((resolve, reject) => {
      let status = 200;
      const res = {
        status(c) { status = c; return this; },
        json(body) { resolve({ status, body }); return this; },
      };
      scanTicket({ user: { id: String(staff), role: "admin" }, body: { userTicketId: String(oid()), token: "ORD-1" } }, res, reject);
    });

  test("the organizer sees buyer, amount, type and quantity, also on a repeat", async () => {
    const { staff } = await setup();
    const first = await scan(staff);
    assert.deepEqual(
      [first.body.scan.buyer, first.body.scan.amount, first.body.scan.ticketName, first.body.scan.quantity],
      ["Abel Kebede", 1000, "VIP", 2],
    );
    const again = await scan(staff);
    assert.equal(again.status, 409);
    assert.equal(again.body.scan.buyer, "Abel Kebede");
  });

  test("the super admin sees the amount too", async () => {
    await setup();
    const out = await scanAnyTicket("ORD-1", oid());
    assert.deepEqual([out.holder.name, out.ticket.amount], ["Abel Kebede", 1000]);
  });

  test("a door sale keeps and shows who paid", async () => {
    const { staff, tier } = await setup();
    const sale = await sellAtDoor(
      { staffUserId: staff, ticketId: tier._id, receiptInput: "https://transactioninfo.ethiotelecom.et/r/1" },
      { verify: async () => ({ receipt: { transactionStatus: "Completed", creditedPartyName: "Selam", payerName: " Hanna ", settledAmount: 500, receiptNo: "D1", paymentDate: new Date().toISOString() } }) },
    );
    assert.equal(sale.payer, "Hanna");
    assert.equal((await UserTicketModel.findOne({ orderNo: sale.orderNo }).lean()).payerName, "Hanna");
    const out = await scanAnyTicket(sale.orderNo, oid());
    assert.equal(out.holder.name, "Hanna");
  });
});
