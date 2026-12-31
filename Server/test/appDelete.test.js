// Deleting your own account from the phone app.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { app, request, bearer, login, register, registerOrganizer, closeRedis, PASSWORD } from "./helpers/appServer.js";
import { startAppDb } from "./helpers/appDb.js";
import { seedEvent } from "./helpers/telegramFixtures.js";

const { AppSession } = await import("../models/appSession.model.js");
const { UserModel } = await import("../models/user.model.js");
const { ProfileModel } = await import("../models/profile.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { Event } = await import("../models/events.model.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { InsightVisit } = await import("../models/insightVisit.model.js");
const { Invitation } = await import("../models/invitation.model.js");
const { ScanLog } = await import("../models/scanLog.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { CommentModel } = await import("../models/comment.model.js");
const { wishlistModel } = await import("../models/wishlist.model.js");
const { notificationModel } = await import("../models/notification.model.js");

let db;
before(async () => (db = await startAppDb()));
after(async () => {
  closeRedis();
  await db.stop();
});
beforeEach(async () => db.reset());

const remove = (auth, body = { password: PASSWORD }) => request(app).delete("/api/app/me").set(auth).send(body);
const buyer = async () => {
  const auth = bearer((await register()).body.token);
  return { auth, user: await UserModel.findOne({ email: "buyer@example.com" }).lean() };
};
const order = (userId, tierId, extra = {}) =>
  UserTicketModel.create({
    userId, ticketId: tierId, orderNo: `O-${new mongoose.Types.ObjectId()}`, quantity: 1, totalAmount: 300,
    isVerified: true, status: "paid", phone: "+251911223344", receiptUrl: "https://receipt.test/1",
    attendees: [{ answers: [{ fieldId: "q", label: "Name", type: "short", value: "Abel" }] }], ...extra,
  });

test("the password is required", async () => {
  const { auth } = await buyer();
  for (const body of [{}, { password: "wrong-wrong" }, { password: { $ne: null } }, { confirmTickets: true }]) {
    const answer = await remove(auth, body);
    assert.equal(answer.status, 403, JSON.stringify(body));
    assert.equal(answer.body.message, "Wrong password");
  }
  assert.equal((await UserModel.findOne().lean()).deletedAt, null);
});

test("a buyer with a coming ticket must confirm; then personal details are gone and orders stay", async () => {
  const { tier, event } = await seedEvent({ price: 300 });
  const eventId = event?._id ?? (await Event.findOne().lean())._id;
  const { auth, user } = await buyer();
  const kept = await order(user._id, tier._id);
  const hold = await order(user._id, tier._id, { status: "pending", isVerified: false, expiresAt: new Date(Date.now() + 60_000) });
  const door = await order(user._id, tier._id, { channel: "door", payerName: "Someone Else" });
  await wishlistModel.create({ userId: user._id, items: [{ eventId }] });
  await notificationModel.create({ userId: user._id, notifications: [] });
  await InsightVisit.create({ visitId: "v", visitorId: "d", userId: user._id });
  const profile = await ProfileModel.findOne({ userId: user._id }).lean();
  await CommentModel.create({ eventId, userId: user._id, userProfile: profile._id, text: "call me 0911" });
  await Invitation.create({ eventId, adminId: new mongoose.Types.ObjectId(), orderId: new mongoose.Types.ObjectId(), email: user.email, phone: "0911" });
  await ScanLog.create({ orderId: kept._id, buyerName: "Abel Tesfaye", result: "checked_in" });
  await TelegramAccount.create({ telegramId: "77", userId: user._id, name: "Abel" });
  await TicketModel.updateOne({ _id: tier._id }, { $inc: { availableQuantity: -1 } });
  const seats = (await TicketModel.findById(tier._id).lean()).availableQuantity;

  const refused = await remove(auth);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, "TICKETS_AHEAD");
  assert.equal((await remove(auth, { password: PASSWORD, confirmTickets: "true" })).status, 409);
  assert.deepEqual((await remove(auth, { password: PASSWORD, confirmTickets: true })).body, { success: true });

  const gone = await UserModel.findById(user._id).lean();
  assert.match(gone.email, /@deleted\.invalid$/);
  assert.ok(gone.deletedAt);
  assert.ok(!gone.password.startsWith("$2"));
  assert.equal((await login("buyer@example.com")).status, 401);
  assert.equal((await request(app).get("/api/app/me").set(auth)).status, 401);
  assert.equal(await AppSession.countDocuments(), 0);
  const scrubbed = await ProfileModel.findOne({ userId: user._id }).lean();
  assert.equal(scrubbed.fullName, "Deleted account");
  assert.equal(scrubbed.username, undefined);
  const stored = await UserTicketModel.findById(kept._id).lean();
  assert.deepEqual([stored.status, stored.totalAmount, stored.phone, stored.receiptUrl, stored.attendees], ["paid", 300, "", "", undefined]);
  assert.equal((await UserTicketModel.findById(hold._id).lean()).status, "cancelled");
  assert.equal((await TicketModel.findById(tier._id).lean()).availableQuantity, seats + 1);
  assert.equal((await UserTicketModel.findById(door._id).lean()).payerName, "Someone Else");
  assert.equal(await wishlistModel.countDocuments(), 0);
  assert.equal(await notificationModel.countDocuments(), 0);
  assert.equal(await InsightVisit.countDocuments(), 0);
  assert.equal((await CommentModel.findOne().lean()).text, "This comment was removed");
  assert.equal((await Invitation.findOne().lean()).email, undefined);
  assert.equal((await ScanLog.findOne().lean()).buyerName, "Deleted account");
  assert.notEqual(String((await TelegramAccount.findOne().lean()).userId), String(user._id));
  // The address is free again.
  assert.equal((await register()).status, 201);
});

test("a ticket for a past event does not stand in the way", async () => {
  const { tier } = await seedEvent({ price: 300, startsIn: -100 * 3_600_000 });
  const { auth, user } = await buyer();
  await order(user._id, tier._id);
  assert.equal((await remove(auth)).status, 200);
});

test("an organizer with sold or held tickets is refused; otherwise coming events are unpublished", async () => {
  const auth = bearer((await registerOrganizer()).body.token);
  const user = await UserModel.findOne().lean();
  const profile = await AdminProfile.findOne().lean();
  const { tier } = await seedEvent({ price: 300 });
  const event = await Event.findOneAndUpdate({}, { adminId: profile._id }, { new: true }).lean();
  const sold = await order(new mongoose.Types.ObjectId(), tier._id);
  await TelegramAccount.create({ telegramId: "88", organizerUserId: user._id });
  await AuditLog.create({ actorId: user._id, actorEmail: user.email, action: "organizer.details", ip: "1.2.3.4", metadata: { before: { phone: "0911" }, after: { phone: "0922" } } });

  const refused = await remove(auth, { password: PASSWORD, confirmTickets: true });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, "TICKETS_SOLD");
  assert.equal((await Event.findById(event._id).lean()).status, "published");

  await UserTicketModel.updateOne({ _id: sold._id }, { status: "pending", expiresAt: new Date(Date.now() + 60_000) });
  assert.equal((await remove(auth)).body.code, "PAYMENT_WAITING");

  await UserTicketModel.updateOne({ _id: sold._id }, { status: "refunded" });
  assert.equal((await remove(auth)).status, 200);
  assert.equal((await Event.findById(event._id).lean()).status, "draft");
  const scrubbed = await AdminProfile.findById(profile._id).lean();
  assert.deepEqual([scrubbed.phone, scrubbed.email, scrubbed.firstName, scrubbed.paymentMethods], ["", "", "Deleted", []]);
  assert.equal(scrubbed.organizationName, "Sunrise Events");
  assert.equal((await TelegramAccount.findOne().lean()).organizerUserId, undefined);
  const audit = await AuditLog.findOne({ action: "organizer.details" }).lean();
  assert.deepEqual([audit.actorEmail, audit.ip, audit.metadata.before.phone], ["", "", undefined]);
  assert.equal((await login("org@example.com", "organizer")).status, 401);
});

test("a run that stopped halfway is finished by deleting again", async () => {
  const { auth, user } = await buyer();
  const failing = notificationModel.deleteMany;
  notificationModel.deleteMany = () => Promise.reject(new Error("database went away: secret-detail"));
  const broken = await remove(auth);
  notificationModel.deleteMany = failing;
  assert.equal(broken.status, 500);
  assert.ok(!JSON.stringify(broken.body).includes("secret-detail"));
  assert.equal((await remove(auth)).status, 200);
  assert.match((await UserModel.findById(user._id).lean()).email, /@deleted\.invalid$/);
});
