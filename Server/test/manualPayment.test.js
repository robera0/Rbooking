import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { PlatformSetting } from "../models/platformSetting.model.js";
import redisClient from "../config/redis.js";
import { markOrderPaid } from "../service/superAdminActions.service.js";
import { checkOrderReceipt } from "../service/manualPayment.service.js";

let mongo;
let seeded;
let req;

const models = [
  Event,
  TicketModel,
  UserModel,
  ProfileModel,
  AdminProfile,
  UserTicketModel,
  AuditLog,
  PlatformSetting,
];

before(async () => {
  mongo = await startTestMongo();
});

after(async () => {
  await mongo.stop();
  await redisClient.quit().catch(() => {});
});

beforeEach(async () => {
  await Promise.all(models.map((model) => model.deleteMany({})));
  seeded = await seed();
  req = {
    user: { id: String(seeded.superAdmin._id), email: "root@example.com", role: "super_admin" },
    ip: "127.0.0.1",
    headers: {},
  };
});

const rejects = (promise, status) =>
  assert.rejects(promise, (error) => error.statusCode === status);

const order = (overrides) =>
  UserTicketModel.create({
    userId: seeded.buyer._id,
    ticketId: seeded.tier._id,
    ticketType: "VIP",
    isVerified: false,
    quantity: 2,
    totalAmount: 1000,
    ...overrides,
  });

async function seed() {
  const superAdmin = await UserModel.create({ email: "root@example.com", password: "x", role: "super_admin" });
  const organizerUser = await UserModel.create({ email: "org@example.com", password: "x", role: "admin" });
  const organizer = await AdminProfile.create({
    userId: organizerUser._id,
    firstName: "Org",
    lastName: "One",
    email: "org@example.com",
    phone: "+251900000000",
    organizationName: "Org One",
    paymentMethods: [{ provider: "Telebirr", accountNumber: "0911000000", receiverName: "Org One" }],
  });
  const buyer = await UserModel.create({ email: "buyer@example.com", password: "x" });
  await ProfileModel.create({ userId: buyer._id, fullName: "Buyer One", phone: "+251911111111" });
  const event = await Event.create({
    type: "generic",
    name: "Manual Pay Event",
    adminId: organizer._id,
    status: "published",
    dates: { start: { dateTime: new Date(Date.now() + 7 * 86400000) }, timezone: "Africa/Addis_Ababa" },
    links: { venues: { name: "Venue", city: "Addis Ababa" } },
  });
  const tier = await TicketModel.create({
    eventId: event._id,
    name: "VIP",
    price: 500,
    totalQuantity: 100,
    availableQuantity: 90,
  });
  return { superAdmin, buyer, organizer, event, tier };
}

const seatsLeft = async () => (await TicketModel.findById(seeded.tier._id).lean()).availableQuantity;

test("an expired order can be approved: seats are taken again and it is audited", async () => {
  const expired = await order({
    orderNo: "ORD-EXP-1",
    status: "expired",
    expiresAt: new Date(Date.now() - 3600000),
  });
  const result = await markOrderPaid(req, String(expired._id), {
    note: "Paid at 14:02, buyer sent screenshot",
    reference: "DLX1234567",
  });
  assert.equal(result.status, "paid");
  const stored = await UserTicketModel.findById(expired._id).lean();
  assert.equal(stored.status, "paid");
  assert.equal(stored.isVerified, true);
  assert.equal(stored.referenceId, "DLX1234567");
  assert.equal(await seatsLeft(), 88);
  const audit = await AuditLog.findOne({ action: "order.mark_paid" }).lean();
  assert.equal(audit.metadata.before, "expired");
  assert.equal(audit.metadata.seatsRetaken, 2);
});

test("an expired order needs a written reason", async () => {
  const expired = await order({ orderNo: "ORD-EXP-2", status: "expired", expiresAt: new Date(Date.now() - 1000) });
  await rejects(markOrderPaid(req, String(expired._id), {}), 400);
  assert.equal((await UserTicketModel.findById(expired._id).lean()).status, "expired");
  assert.equal(await seatsLeft(), 90);
});

test("an expired order is refused, and stays expired, when the tier is full", async () => {
  await TicketModel.updateOne({ _id: seeded.tier._id }, { availableQuantity: 1 });
  const expired = await order({ orderNo: "ORD-EXP-3", status: "expired", expiresAt: new Date(Date.now() - 1000) });
  await rejects(markOrderPaid(req, String(expired._id), { note: "paid" }), 409);
  assert.equal((await UserTicketModel.findById(expired._id).lean()).status, "expired");
  assert.equal(await seatsLeft(), 1);
});

test("a lapsed order the sweep has not reached keeps its seats and is approved", async () => {
  const lapsed = await order({ orderNo: "ORD-LAPSE", status: "pending", expiresAt: new Date(Date.now() - 1000) });
  await markOrderPaid(req, String(lapsed._id), { note: "paid late" });
  assert.equal((await UserTicketModel.findById(lapsed._id).lean()).status, "paid");
  assert.equal(await seatsLeft(), 90);
});

test("a receipt already used cannot approve a second order and seats are given back", async () => {
  const first = await order({ orderNo: "ORD-A", status: "paid", isVerified: true, referenceId: "DLUSED" });
  assert.ok(first);
  const expired = await order({ orderNo: "ORD-EXP-4", status: "expired", expiresAt: new Date(Date.now() - 1000) });
  await rejects(markOrderPaid(req, String(expired._id), { note: "x", reference: "DLUSED" }), 409);
  assert.equal((await UserTicketModel.findById(expired._id).lean()).status, "expired");
  assert.equal(await seatsLeft(), 90);
});

test("a cancelled order still cannot be marked paid", async () => {
  const cancelled = await order({ orderNo: "ORD-CAN", status: "cancelled" });
  await rejects(markOrderPaid(req, String(cancelled._id), { note: "x" }), 409);
});

const goodReceipt = (overrides = {}) => ({
  receipt: {
    receiptNo: "DLCHECK01",
    transactionStatus: "Completed",
    settledAmount: "1,000 Birr",
    creditedPartyName: "Org One",
    ...overrides,
  },
});

test("checking a receipt compares it with the order and approves nothing", async () => {
  const expired = await order({ orderNo: "ORD-CHK-1", status: "expired", expiresAt: new Date(Date.now() - 1000) });
  const result = await checkOrderReceipt(req, String(expired._id), {
    receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/DLCHECK01",
    lookup: async () => goodReceipt(),
  });
  assert.equal(result.checks.amountMatches, true);
  assert.equal(result.checks.receiverMatches, true);
  assert.equal(result.checks.completed, true);
  assert.equal(result.checks.alreadyUsed, false);
  assert.equal(result.receipt.receiptNo, "DLCHECK01");
  assert.equal(result.order.status, "expired");
  assert.equal((await UserTicketModel.findById(expired._id).lean()).status, "expired");
});

test("checking shows wrong amount, wrong receiver and a receipt used elsewhere", async () => {
  await order({ orderNo: "ORD-USED", status: "paid", isVerified: true, referenceId: "DLCHECK01" });
  const pending = await order({ orderNo: "ORD-CHK-2", status: "expired", expiresAt: new Date(Date.now() - 1000) });
  const result = await checkOrderReceipt(req, String(pending._id), {
    receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/DLCHECK01",
    lookup: async () => goodReceipt({ settledAmount: "900 Birr", creditedPartyName: "Somebody Else" }),
  });
  assert.equal(result.checks.amountMatches, false);
  assert.equal(result.checks.receiverMatches, false);
  assert.equal(result.checks.alreadyUsed, true);
  assert.equal(result.checks.usedByOrderNo, "ORD-USED");
});

test("checking reports a receipt the provider could not find", async () => {
  const expired = await order({ orderNo: "ORD-CHK-3", status: "expired", expiresAt: new Date(Date.now() - 1000) });
  await rejects(
    checkOrderReceipt(req, String(expired._id), {
      receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/NOPE",
      lookup: async () => ({ error: "Invalid URL" }),
    }),
    422,
  );
  await rejects(checkOrderReceipt(req, String(expired._id), { receiptUrl: "not a link", lookup: async () => ({}) }), 400);
});
