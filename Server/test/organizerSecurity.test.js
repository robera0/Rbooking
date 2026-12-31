import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";

const { default: redisClient } = await import("../config/redis.js");
await import("../models/comment.model.js");
const { createTickets } = await import("../controllers/events.controller.js");
const { suspendUsers, updateUser } = await import("../controllers/admin.controller.js");
const { updateAdminSettings } = await import("../controllers/adminSettings.controller.js");
const { recordAudit } = await import("../service/audit.service.js");
const { UserModel } = await import("../models/user.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AdminSettingsModel } = await import("../models/adminSettings.model.js");
const { Event } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");

let mongo;
let owner;
let intruder;
let boss;
let event;
let tier;
const user = (email, role) => UserModel.create({ email, password: "x", role });
const profileFor = (account) =>
  AdminProfile.create({ userId: account._id, firstName: "A", lastName: "B", phone: "0900000000", email: account.email, organizationName: account.email });
const as = (account) => ({ id: String(account._id), email: account.email, role: account.role });

// Runs a controller and returns what it answered.
const run = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = {
      code: 200,
      status(code) { this.code = code; return this; },
      json(body) { resolve({ code: this.code, body }); return this; },
    };
    handler({ params: {}, body: {}, headers: {}, ...req }, res, reject);
  });

before(async () => {
  mongo = await startTestMongo();
  owner = await user("owner@x.test", "admin");
  intruder = await user("intruder@x.test", "admin");
  boss = await user("boss@x.test", "super_admin");
  const ownerProfile = await profileFor(owner);
  await profileFor(intruder);
  event = await Event.create({ type: "generic", name: "Mine", status: "published", adminId: ownerProfile._id, links: { venues: { name: "Hall" } } });
  tier = await TicketModel.create({ eventId: event._id, name: "VIP", price: 500, totalQuantity: 10, availableQuantity: 10 });
  // The super admin once bought a ticket to the intruder's event.
  const theirs = await Event.create({ type: "generic", name: "Theirs", status: "published", adminId: (await AdminProfile.findOne({ userId: intruder._id }))._id, links: { venues: { name: "Hall" } } });
  const theirTier = await TicketModel.create({ eventId: theirs._id, name: "R", price: 1, totalQuantity: 5, availableQuantity: 4 });
  await UserTicketModel.collection.insertOne({ userId: boss._id, ticketId: theirTier._id, status: "paid", orderNo: "ORD-x", quantity: 1, totalAmount: 1 });
});
after(async () => {
  redisClient.disconnect?.();
  await mongo.stop();
});

test("an organizer cannot change another organizer's ticket types", async () => {
  const answer = await run(createTickets, {
    user: as(intruder), params: { eventId: String(event._id) },
    body: { tickets: [{ name: "VIP", price: 0, capacity: 1000 }] },
  });
  assert.equal(answer.code, 404);
  assert.equal((await TicketModel.findById(tier._id)).price, 500);
});

test("an organizer cannot suspend or change an account that is not a buyer", async () => {
  const suspended = await run(suspendUsers, { user: as(intruder), body: { userIds: [String(boss._id)] } });
  assert.equal(suspended.code, 403);
  const changed = await run(updateUser, { user: as(intruder), params: { userId: String(boss._id) }, body: { status: "suspended" } });
  assert.equal(changed.code, 403);
});

test("payment settings cannot be moved to another account, and the request body survives", async () => {
  const req = {
    user: as(owner),
    body: { adminId: String(intruder._id), paymentMethods: [{ provider: "Telebirr", accountNumber: "0900000000", receiverName: "A" }] },
  };
  await run(updateAdminSettings, req);
  assert.equal(await AdminSettingsModel.countDocuments({ adminId: intruder._id }), 0);
  assert.ok(req.body.paymentMethods, "the audit reads the body afterwards");
});

test("an action taken for an organizer is recorded under the super admin", async () => {
  await recordAudit({ req: { actor: as(boss), user: as(owner) }, action: "user.suspend" });
  const row = await AuditLog.findOne({ action: "user.suspend" }).sort({ _id: -1 }).lean();
  assert.equal(row.actorEmail, "boss@x.test");
  assert.equal(row.metadata.onBehalfOf, String(owner._id));
});
