// The last line of defence: an organizer made in Telegram who is not approved
// cannot take money, even when a paid event is somehow on sale.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";
import { app, request, bearer, webCookie, newOrganizer, savePayment, addDraft, oid } from "./helpers/organizerApp.js";

const { default: ticketRouter } = await import("../routes/ticket.routes.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { UserModel } = await import("../models/user.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { Event } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");

const MODELS = [TelegramAccount, UserModel, UserTicketModel, AdminProfile, AuditLog, Event, TicketModel];
let mongo;
before(async () => {
  app.use("/api/auth", ticketRouter);
  mongo = await startTestMongo();
  await Promise.all(MODELS.map((m) => m.init()));
});
after(async () => mongo.stop());
beforeEach(async () => {
  await Promise.all(MODELS.map((m) => m.deleteMany({})));
});

const buy = (auth, ticketId) =>
  request(app).post(`/api/auth/ticket/${ticketId}/purchase`).set(auth).send({ quantity: 1, phone: "0911234567" });

// Written straight to the database: the saving rules would refuse it.
async function forcedOnSale(id, price) {
  const who = await newOrganizer(id);
  await savePayment(who.organizer);
  const eventId = (await addDraft(bearer(who.organizer))).body.event._id;
  await Event.updateOne({ _id: eventId }, { $set: { status: "published" } });
  const ticket = await TicketModel.create({ eventId, name: "Regular", price, totalQuantity: 5, availableQuantity: 5 });
  return { ...who, ticketId: String(ticket._id) };
}

test("a paid ticket of an unapproved Telegram organizer cannot be bought", async () => {
  const { buyer, ticketId } = await forcedOnSale(60, 300);
  for (const auth of [bearer(buyer), webCookie(oid(), "user")]) {
    const refused = await buy(auth, ticketId);
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /not on sale right now/);
  }
  assert.equal(await UserTicketModel.countDocuments(), 0);
  assert.equal((await TicketModel.findById(ticketId)).availableQuantity, 5);
});

test("it can be bought once approved, and no longer when that is taken back", async () => {
  const { buyer, ticketId } = await forcedOnSale(61, 300);
  await AdminProfile.updateMany({}, { isVerified: true });
  assert.ok((await buy(bearer(buyer), ticketId)).status < 300);
  await AdminProfile.updateMany({}, { isVerified: false });
  assert.equal((await buy(bearer(buyer), ticketId)).status, 409);
});

test("free tickets need no approval", async () => {
  const { buyer, ticketId } = await forcedOnSale(62, 0);
  assert.ok((await buy(bearer(buyer), ticketId)).status < 300);
});

test("changing the organizer's name is on record with the old one", async () => {
  const { organizer } = await newOrganizer(63);
  await request(app).patch("/api/telegram/organizer").set(bearer(organizer)).send({ organizationName: "Other Name" }).expect(200);
  const entry = await AuditLog.findOne({ action: "organizer.details" }).lean();
  assert.deepEqual(entry.metadata.before, { organizationName: "Sunrise Events" });
  assert.deepEqual(entry.metadata.after, { organizationName: "Other Name" });
});
