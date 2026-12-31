import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import {
  app, request, bearer, webCookie, newOrganizer, savePayment, addDraft, patchEvent, tier, dates, oid,
} from "./helpers/organizerApp.js";

const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { TelegramMessage } = await import("../models/telegramMessage.model.js");
const { UserModel } = await import("../models/user.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { Event } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { verifyOrganizer } = await import("../service/superAdminActions.service.js");
const { listOrganizers, getOverview, getOrganizerDetail } = await import("../service/superAdminConsole.service.js");
const { renderMessage } = await import("../utils/telegramText.js");

const MODELS = [TelegramAccount, TelegramMessage, UserModel, AdminProfile, AuditLog, Event, TicketModel];
let mongo;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all(MODELS.map((m) => m.init()));
});
after(async () => mongo.stop());
beforeEach(async () => {
  await Promise.all(MODELS.map((m) => m.deleteMany({})));
});

const admin = { user: { id: String(oid()), role: "super_admin" } };
const profileOf = async (id) => {
  const account = await TelegramAccount.findOne({ telegramId: String(id) }).lean();
  return AdminProfile.findOne({ userId: account.ownOrganizerId }).lean();
};
const eventOf = (id) => Event.findById(id).lean();
const ticketsOf = (eventId) => TicketModel.find({ eventId }).sort({ price: 1 }).lean();

/** An organizer with a payment account and a draft. */
async function setup(id, { verified = false, payment = true } = {}) {
  const who = await newOrganizer(id);
  const auth = bearer(who.organizer);
  if (payment) await savePayment(who.organizer);
  if (verified) await AdminProfile.updateMany({}, { isVerified: true });
  const eventId = (await addDraft(auth)).body.event._id;
  return { ...who, auth, eventId, profile: await profileOf(id) };
}
const publish = (auth, eventId, priceRanges) =>
  patchEvent(auth, eventId, { status: "published", ...(priceRanges && { priceRanges }) });

test("a draft, then tickets and publishing", async () => {
  const { auth, eventId } = await setup(1, { verified: true });
  const answer = await publish(auth, eventId, [tier(150)]);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.code, undefined);
  assert.equal((await eventOf(eventId)).status, "published");
  assert.equal((await ticketsOf(eventId))[0].price, 150);
});

test("publishing needs an active ticket, sent or already stored", async () => {
  const { auth, eventId } = await setup(2);
  for (const priceRanges of [undefined, [], [tier(0, { isActive: false })]]) {
    const answer = await publish(auth, eventId, priceRanges);
    assert.equal(answer.status, 400);
    assert.match(answer.body.message, /at least one ticket/);
  }
  assert.equal((await eventOf(eventId)).status, "draft");
  await patchEvent(auth, eventId, { priceRanges: [tier(0)] });
  assert.equal((await publish(auth, eventId)).status, 200);
});

test("paid tickets need a payment account, on publishing and afterwards", async () => {
  const { auth, eventId } = await setup(3, { verified: true, payment: false });
  assert.match((await publish(auth, eventId, [tier(100)])).body.message, /payment account/);
  await patchEvent(auth, eventId, { priceRanges: [tier(100)] });
  assert.equal((await publish(auth, eventId)).status, 400);
  await patchEvent(auth, eventId, { priceRanges: [tier(0)] });
  assert.equal((await publish(auth, eventId)).status, 200);
  const stored = await ticketsOf(eventId);
  const raised = await patchEvent(auth, eventId, { priceRanges: [tier(100, { ticketId: String(stored[0]._id) })] });
  assert.equal(raised.status, 400);
  assert.equal((await ticketsOf(eventId))[0].price, 0);
});

test("a new event from Telegram is always a draft", async () => {
  const { organizer } = await newOrganizer(4);
  const refused = await addDraft(bearer(organizer), { status: "published" });
  assert.equal(refused.status, 400);
  assert.equal(await Event.countDocuments({}), 0);
  const made = await addDraft(bearer(organizer), { status: undefined });
  assert.equal(made.body.event.status, "draft");
});

test("statuses that would count as on sale are refused", async () => {
  const { auth, eventId } = await setup(5);
  assert.equal((await patchEvent(auth, eventId, { status: "onsale" })).status, 400);
  assert.equal((await eventOf(eventId)).status, "draft");
});

test("someone else's event is not found", async () => {
  const first = await setup(6);
  const second = await setup(7);
  const answer = await patchEvent(second.auth, first.eventId, { name: "Taken" });
  assert.equal(answer.status, 404);
  assert.equal((await eventOf(first.eventId)).name, "Night Market");
});

test("cancelling keeps pictures sent back, and is final", async () => {
  const { auth, eventId } = await setup(8);
  await Event.updateOne({ _id: eventId }, { pictures: ["https://pictures.test/a.jpg"] });
  const answer = await patchEvent(auth, eventId, {
    status: "cancelled",
    existingPictures: JSON.stringify(["https://pictures.test/a.jpg"]),
  });
  assert.equal(answer.status, 200);
  assert.deepEqual((await eventOf(eventId)).pictures, ["https://pictures.test/a.jpg"]);
  assert.equal((await patchEvent(auth, eventId, { name: "x" })).status, 409);
});

test("approval: publishing a paid event keeps a draft and asks once", async () => {
  const { auth, eventId, organizer } = await setup(20);
  const first = await publish(auth, eventId, [tier(200)]);
  assert.equal(first.status, 200);
  assert.equal(first.body.code, "APPROVAL_NEEDED");
  assert.equal((await eventOf(eventId)).status, "draft");
  assert.equal((await ticketsOf(eventId))[0].price, 200);
  const asked = (await profileOf(20)).approvalRequestedAt;
  assert.ok(asked);
  await publish(auth, eventId);
  assert.deepEqual((await profileOf(20)).approvalRequestedAt, asked);
  const state = (await request(app).get("/api/telegram/organizer").set(bearer(organizer))).body.organizer.approval;
  assert.deepEqual(state, { state: "waiting", reason: "", eventId });
});

test("approval: omitting the tickets does not get a stored paid ticket on sale", async () => {
  const { auth, eventId } = await setup(21);
  await patchEvent(auth, eventId, { priceRanges: [tier(50)] });
  assert.equal((await publish(auth, eventId)).body.code, "APPROVAL_NEEDED");
  assert.equal((await eventOf(eventId)).status, "draft");
});

test("approval: a published free event cannot be made paid, and stays published", async () => {
  const { auth, eventId } = await setup(22);
  await publish(auth, eventId, [tier(0), tier(100, { type: "VIP", isActive: false })]);
  assert.equal((await eventOf(eventId)).status, "published");
  const [free, vip] = await ticketsOf(eventId);
  const attempts = [
    [tier(75, { ticketId: String(free._id) })],
    [tier(0, { ticketId: String(free._id) }), tier(100, { ticketId: String(vip._id), type: "VIP", isActive: true })],
    [tier(0, { ticketId: String(free._id) }), tier(10, { type: "Extra" })],
  ];
  for (const priceRanges of attempts) {
    const answer = await patchEvent(auth, eventId, { status: "draft", name: "Changed", priceRanges });
    assert.equal(answer.status, 409);
    assert.equal(answer.body.code, "APPROVAL_NEEDED");
    assert.match(answer.body.message, /unchanged/);
  }
  const event = await eventOf(eventId);
  assert.equal(event.status, "published");
  assert.equal(event.name, "Night Market");
  assert.deepEqual((await ticketsOf(eventId)).map((t) => [t.price, t.isActive]), [[0, true], [100, false]]);
  assert.equal((await patchEvent(auth, eventId, { name: "Renamed" })).status, 200);
});

test("approval: the tickets route and a direct create follow the owner, not the token", async () => {
  const { auth, eventId, profile } = await setup(23);
  await publish(auth, eventId, [tier(0)]);
  // The website routes, signed in as that owner.
  const cookie = webCookie(profile.userId);
  const tickets = (list) => request(app).post(`/api/auth/admin/events/${eventId}/tickets`).set(cookie).send({ tickets: list });
  assert.equal((await tickets([{ name: "Regular", price: 90, capacity: 50 }])).status, 409);
  assert.equal((await tickets([{ name: "VIP", price: 90, capacity: 5 }])).status, 409);
  assert.equal((await ticketsOf(eventId)).length, 1);
  const created = await addDraft(cookie, { status: "published", priceRanges: JSON.stringify([tier(90)]) });
  assert.equal(created.body.code, "APPROVAL_NEEDED");
  assert.equal(created.body.event.status, "draft");
  const unnamed = await addDraft(cookie, { status: undefined, priceRanges: JSON.stringify([tier(90)]) });
  assert.equal(unnamed.body.event.status, "draft");
});

test("approval: website organizers and the super admin are unaffected", async () => {
  const userId = oid();
  await UserModel.create({ _id: userId, email: "web@example.com", role: "admin", password: "x" });
  await AdminProfile.create({
    userId, firstName: "W", lastName: "O", phone: "0911", email: "web@example.com", organizationName: "Web",
  });
  const created = await addDraft(webCookie(userId), { status: "published", priceRanges: JSON.stringify([tier(90)]) });
  assert.equal(created.body.event.status, "published");
  assert.equal(created.body.code, undefined);

  const { eventId } = await setup(24);
  const answer = await publish(webCookie(oid(), "super_admin"), eventId, [tier(300)]);
  assert.equal(answer.status, 200);
  assert.equal((await eventOf(eventId)).status, "published");
});

const messages = (kind) => TelegramMessage.find({ kind }).lean();

test("approval: approving tells the person once, even on another account", async () => {
  const { auth, eventId, profile } = await setup(25);
  await publish(auth, eventId, [tier(200)]);
  await TelegramAccount.updateOne({ telegramId: "25" }, { organizerUserId: oid() });
  await verifyOrganizer(admin, String(profile._id), { verified: true });
  await verifyOrganizer(admin, String(profile._id), { verified: true });
  assert.equal((await messages("approved")).length, 1);
  assert.equal((await messages("approved"))[0].telegramId, "25");
  const after = await profileOf(25);
  assert.equal(after.approvalRequestedAt, null);
  assert.equal(after.isVerified, true);
  assert.equal((await eventOf(eventId)).status, "draft");
});

test("approval: a refusal sends the reason once, and publishing asks again", async () => {
  const { auth, eventId, profile, organizer } = await setup(26);
  await publish(auth, eventId, [tier(200)]);
  const refuse = () => verifyOrganizer(admin, String(profile._id), { verified: false, note: "Send your <ID>" });
  await refuse();
  await refuse();
  const [message, ...rest] = await messages("refused");
  assert.equal(rest.length, 0);
  assert.match(renderMessage("refused", "en", message.payload).text, /Reason: Send your &#60;ID&#62;/);
  assert.match(renderMessage("approved", "am", {}).text, /Paysso/);
  const state = async () => (await request(app).get("/api/telegram/organizer").set(bearer(organizer))).body.organizer.approval;
  assert.equal((await state()).state, "refused");
  assert.equal((await state()).reason, "Send your <ID>");
  await publish(auth, eventId);
  assert.equal((await state()).state, "waiting");
  assert.equal((await profileOf(26)).rejectionReason, "");
});

test("approval: a message that cannot be queued does not fail the decision", async () => {
  const { auth, eventId, profile } = await setup(27);
  await publish(auth, eventId, [tier(200)]);
  const original = TelegramMessage.updateOne;
  TelegramMessage.updateOne = () => Promise.reject(new Error("down"));
  try {
    assert.equal((await verifyOrganizer(admin, String(profile._id), { verified: true })).verified, true);
  } finally {
    TelegramMessage.updateOne = original;
  }
});

test("approval: the admin list shows who is waiting, oldest first", async () => {
  const first = await setup(30);
  const second = await setup(31);
  await setup(32);
  await publish(second.auth, second.eventId, [tier(5)]);
  await publish(first.auth, first.eventId, [tier(5)]);
  await AdminProfile.updateOne({ _id: second.profile._id }, { approvalRequestedAt: new Date(Date.now() - 60_000) });
  const waiting = await listOrganizers({ waiting: true, page: 1, limit: 10 });
  assert.equal(waiting.total, 2);
  assert.deepEqual(waiting.rows.map((r) => r.id), [String(second.profile._id), String(first.profile._id)]);
  assert.equal(waiting.rows[0].madeInTelegram, true);
  assert.ok(waiting.rows[0].approvalRequestedAt);
  assert.deepEqual(waiting.rows[0].waitingEvent, { id: second.eventId, name: "Night Market" });
  assert.equal((await listOrganizers({ page: 1, limit: 10 })).total, 3);
  const overview = await getOverview({ from: new Date(0), to: new Date() });
  assert.equal(overview.kpis.organizers.waiting, 2);
  assert.ok(overview.alerts.some((a) => a.href === "/organizers?waiting=true"));
  assert.equal((await getOrganizerDetail(String(first.profile._id))).organizer.madeInTelegram, true);
});

test("two saves of one event run one after the other", async () => {
  const { auth, eventId } = await setup(33);
  await patchEvent(auth, eventId, { priceRanges: [tier(0)] });
  const [a, b] = await Promise.all([
    publish(auth, eventId),
    patchEvent(auth, eventId, { priceRanges: [tier(500, { type: "Late" })] }),
  ]);
  assert.ok(a.status === 200 || b.status === 200);
  const event = await eventOf(eventId);
  const paidOnSale = event.status === "published" && (await ticketsOf(eventId)).some((t) => t.price > 0 && t.isActive);
  assert.equal(paidOnSale, false);
});
