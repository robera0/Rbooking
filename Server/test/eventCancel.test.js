import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET = "test-secret";
process.env.API_KEY ||= "test";
const { updateEventStatus } = await import("../service/superAdminActions.service.js");
const { updateEvent } = await import("../controllers/events.controller.js");
const { deleteEvents, suspendUsers } = await import("../controllers/admin.controller.js");
const { authenticateTokenMiddleware } = await import("../middlewares/authenticateToken.js");
const { default: redisClient } = await import("../config/redis.js");
await import("../models/comment.model.js");
const { Event, GenericEvent } = await import("../models/events.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { UserModel } = await import("../models/user.model.js");
const { notificationModel } = await import("../models/notification.model.js");

let mongo;
let owner;
let seq = 0;
before(async () => {
  mongo = await startTestMongo();
  owner = await UserModel.create({ email: "o@x.test", password: "x", role: "admin" });
  await AdminProfile.create({ userId: owner._id, firstName: "A", lastName: "B", phone: "0900000000", email: "o@x.test", organizationName: "Org" });
});
after(async () => { redisClient.disconnect?.(); await mongo.stop(); });

const call = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { resolve({ code: this.code, body }); return this; }, sendStatus(code) { resolve({ code }); } };
    const done = handler({ params: {}, body: {}, headers: {}, cookies: {}, ...req }, res, (error) => (error ? reject(error) : resolve({ code: "next" })));
    done?.catch?.(reject);
  });
const as = (account) => ({ id: String(account._id), email: account.email, role: account.role });

const setup = async () => {
  const profileId = (await AdminProfile.findOne({ userId: owner._id }))._id;
  const event = await GenericEvent.create({ adminId: profileId, name: "Show", status: "published", links: { venues: { name: "Hall" } } });
  const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 100, totalQuantity: 10, availableQuantity: 7 });
  const order = (status, quantity) => UserTicketModel.create({ userId: new mongoose.Types.ObjectId(), ticketId: tier._id, orderNo: `ORD-${++seq}`, quantity, totalAmount: 100, status, isVerified: status === "paid", expiresAt: new Date(Date.now() + 3600e3) });
  return { event, tier, paid: await order("paid", 1), pending: await order("pending", 2) };
};

test("cancelling releases unpaid holds, tells holders, and cannot be undone by the organizer", async () => {
  const { event, tier, paid, pending } = await setup();
  const params = { eventId: String(event._id) };
  const cancelled = await call(updateEvent, { user: as(owner), params, body: { status: "cancelled" } });
  assert.equal(cancelled.code, 200, cancelled.body?.message);
  assert.equal((await UserTicketModel.findById(pending._id)).status, "cancelled");
  assert.equal((await UserTicketModel.findById(paid._id)).status, "paid");
  assert.equal((await TicketModel.findById(tier._id)).availableQuantity, 9);
  assert.equal(await notificationModel.countDocuments({ userId: paid.userId }), 1);
  const again = await call(updateEvent, { user: as(owner), params, body: { status: "published" } });
  assert.equal(again.code, 409);
});

test("an event with orders cannot be deleted, and an empty one is only hidden", async () => {
  const { event } = await setup();
  const refused = await call(deleteEvents, { user: as(owner), body: { eventIds: [String(event._id)] } });
  assert.equal(refused.code, 409);
  const profileId = (await AdminProfile.findOne({ userId: owner._id }))._id;
  const empty = await GenericEvent.create({ adminId: profileId, name: "Empty", status: "draft", links: { venues: { name: "Hall" } } });
  await call(deleteEvents, { user: as(owner), body: { eventIds: [String(empty._id)] } });
  assert.ok((await Event.findById(empty._id).lean()).deletedAt);
});

test("a super admin cancelling does the same", async () => {
  const { event, paid, pending } = await setup();
  const req = { user: { id: String(new mongoose.Types.ObjectId()), role: "super_admin" }, headers: {} };
  await updateEventStatus(req, String(event._id), { status: "cancelled" });
  assert.equal((await UserTicketModel.findById(pending._id)).status, "cancelled");
  assert.equal(await notificationModel.countDocuments({ userId: paid.userId }), 1);
});

test("an organizer cannot suspend accounts", async () => {
  const answer = await call(suspendUsers, { user: as(owner), body: { userIds: [String(new mongoose.Types.ObjectId())] } });
  assert.equal(answer.code, 403);
});

test("a suspended account is refused even with a valid session", async () => {
  const buyer = await UserModel.create({ email: "b@x.test", password: "x", status: "suspended" });
  const answer = await call(authenticateTokenMiddleware, { cookies: { accessToken: jwt.sign(as(buyer), "test-secret") } });
  assert.equal(answer.code, 403);
});
