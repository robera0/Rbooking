// Buying in the mini app goes through the same endpoints as the website.
import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv, initDataFor, seedEvent } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { default: oditClient } = await import("../service/oditClient.service.js");
const { default: telegramRouter } = await import("../routes/telegram.routes.js");
const { default: ticketRouter } = await import("../routes/ticket.routes.js");
const { googleExchange } = await import("../controllers/auth.controller.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { TelegramMessage } = await import("../models/telegramMessage.model.js");
const { PlatformSetting } = await import("../models/platformSetting.model.js");
const { UserModel } = await import("../models/user.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { markOrderPaid } = await import("../service/superAdminActions.service.js");
const { updateTicketStatus } = await import("../controllers/ticket.controller.js");

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/telegram", telegramRouter);
app.post("/api/auth/google/exchange", googleExchange);
app.use("/api/auth", ticketRouter);
app.use(errorHandler);

let mongo;
let receiptSeq = 0;
const answerReceipts = (amount) => {
  const receiptNo = `RCPT${++receiptSeq}`;
  oditClient.defaults.adapter = async (config) => ({
    data: { ok: true, receipt: { receiptNo, transactionStatus: "Completed", creditedPartyName: "Sample Organizer", settledAmount: `${amount} Birr` } },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
};
const RECEIPT_URL = "https://transactioninfo.ethiotelecom.et/receipt/DAB1C2D3E4";

before(async () => {
  mongo = await startTestMongo();
  await Promise.all([TelegramAccount.init(), TelegramMessage.init(), UserModel.init(), UserTicketModel.init()]);
});
after(async () => mongo.stop());
beforeEach(async () => {
  await Promise.all(
    [TelegramAccount, TelegramMessage, PlatformSetting, UserModel, UserTicketModel, TicketModel].map((m) => m.deleteMany({})),
  );
});

const signIn = async (id = 42) => {
  const { body } = await request(app).post("/api/telegram/session").send({ initData: initDataFor(id) });
  const account = await TelegramAccount.findOne({ telegramId: String(id) }).lean();
  return { auth: { Authorization: `Bearer ${body.token}` }, userId: String(account.userId), paymentMode: body.paymentMode };
};
const buy = (who, tier, body) => request(app).post(`/api/auth/ticket/${tier._id}/purchase`).set(who.auth).send(body);
const verify = (who, orderId) => request(app).post(`/api/auth/ticket/${orderId}/verify`).set(who.auth).send({ receiptUrl: RECEIPT_URL });
const messages = async () => (await TelegramMessage.find().lean()).map((m) => `${m.kind}:${m.telegramId}`).sort();
const setMode = (telegramPayment) => PlatformSetting.updateOne({ key: "platform" }, { telegramPayment }, { upsert: true });
const connectOrganizer = (organizerUserId, telegramId = "900") =>
  TelegramAccount.create({ telegramId, organizerUserId });

test("a free ticket with a form: bought, listed, with a QR per person, one confirmation", async () => {
  const { tier, organizerUserId } = await seedEvent({
    registrationForm: { enabled: true, fields: [{ id: "q1", type: "short", label: "Name", required: true }] },
  });
  await connectOrganizer(organizerUserId);
  const who = await signIn();
  const missing = await buy(who, tier, { quantity: 2 });
  assert.equal(missing.status, 400);
  const bought = await buy(who, tier, { quantity: 2, attendees: [{ q1: "A" }, { q1: "B" }] });
  assert.equal(bought.status, 201);
  assert.equal(bought.body.userTicket.status, "paid");

  const list = await request(app).get("/api/auth/tickets_home").set(who.auth);
  assert.equal(list.body.events.length, 1);
  assert.equal(list.body.events[0].ticketId.eventId.name, "Jazz <Night>");
  assert.match(list.body.events[0].qrCode, /^data:image\/png/);
  const seats = await request(app).get(`/api/auth/tickets_home/${bought.body.userTicket._id}/seats`).set(who.auth);
  assert.equal(seats.body.seats.length, 2);
  assert.deepEqual(await messages(), ["confirmed:42", "sold:900"]);
});

test("sale messages turned off are not queued", async () => {
  const { tier, organizerUserId } = await seedEvent();
  await connectOrganizer(organizerUserId);
  await TelegramAccount.updateOne({ telegramId: "900" }, { notifySales: false });
  await buy(await signIn(), tier, { quantity: 1 });
  assert.deepEqual(await messages(), ["confirmed:42"]);
});

test("another person cannot read the ticket", async () => {
  const { tier } = await seedEvent();
  const bought = await buy(await signIn(1), tier, { quantity: 1 });
  const other = await signIn(2);
  assert.equal((await request(app).get(`/api/auth/tickets_home/${bought.body.userTicket._id}`).set(other.auth)).status, 404);
});

test("paid: reserve, verify the receipt, one confirmation", async () => {
  const { tier } = await seedEvent({ price: 300 });
  const who = await signIn();
  const bought = await buy(who, tier, { quantity: 2, phone: "+251911223344" });
  assert.equal(bought.body.userTicket.status, "pending");
  assert.deepEqual(await messages(), []);
  answerReceipts(600);
  const checked = await verify(who, bought.body.userTicket._id);
  assert.equal(checked.status, 200, JSON.stringify(checked.body));
  assert.equal(checked.body.userTicket.status, "paid");
  await verify(who, bought.body.userTicket._id);
  assert.deepEqual(await messages(), ["confirmed:42"]);
});

test("verify succeeds when queueing fails", async () => {
  const { tier } = await seedEvent({ price: 300 });
  const who = await signIn();
  const bought = await buy(who, tier, { quantity: 1 });
  answerReceipts(300);
  const broken = mock.method(TelegramMessage, "updateOne", () => {
    throw new Error("queue is down");
  });
  try {
    const checked = await verify(who, bought.body.userTicket._id);
    assert.equal(checked.status, 200);
    assert.ok(broken.mock.callCount() > 0);
  } finally {
    broken.mock.restore();
  }
});

test("approving by hand queues exactly one confirmation", async () => {
  const { tier } = await seedEvent({ price: 300 });
  const who = await signIn();
  const bought = await buy(who, tier, { quantity: 1 });
  await PlatformSetting.updateOne({ key: "platform" }, { allowManualPayments: true }, { upsert: true });
  const req = { user: { id: String(new mongoose.Types.ObjectId()), role: "super_admin" }, headers: {}, ip: "::1" };
  await markOrderPaid(req, bought.body.userTicket._id, { note: "Paid at the office", reference: "BANK-1" });
  assert.deepEqual(await messages(), ["confirmed:42"]);
});

test("an organizer marking an order paid queues a confirmation", async () => {
  const { tier } = await seedEvent({ price: 300 });
  const bought = await buy(await signIn(), tier, { quantity: 1 });
  assert.equal(bought.status, 201, `status ${bought.status}: ${bought.text}`);
  const res = { status() { return this; }, json() { return this; } };
  await updateTicketStatus({ params: { ticketId: bought.body.userTicket._id }, body: { status: "paid" }, user: { id: String(new mongoose.Types.ObjectId()), role: "super_admin" }, headers: {}, ip: "::1" }, res);
  assert.deepEqual(await messages(), ["confirmed:42"]);
});

test("website mode: seats are held, in-app verify is refused, the buyer is signed in on the site", async () => {
  const { tier } = await seedEvent({ price: 300 });
  await setMode("website");
  const who = await signIn();
  assert.equal(who.paymentMode, "website");
  const bought = await buy(who, tier, { quantity: 1 });
  assert.equal(bought.status, 201);
  assert.equal((await verify(who, bought.body.userTicket._id)).status, 403);

  const link = await request(app).post("/api/telegram/checkout-link").set(who.auth).send({ orderId: bought.body.userTicket._id });
  assert.equal(link.status, 200);
  const url = new URL(link.body.url);
  assert.equal(url.origin, "https://paysso.test");
  assert.equal(url.searchParams.get("next"), `/tickets_home/verify/${bought.body.userTicket._id}`);
  const site = await request(app).post("/api/auth/google/exchange").send({ code: url.searchParams.get("code") });
  assert.equal(site.status, 200);

  // On the website (cookies, not Telegram) the same order can be verified.
  answerReceipts(300);
  const paid = await request(app)
    .post(`/api/auth/ticket/${bought.body.userTicket._id}/verify`)
    .set("Cookie", site.headers["set-cookie"])
    .send({ receiptUrl: RECEIPT_URL });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
});

test("a checkout link needs website mode and your own order; a real account is not signed in", async () => {
  const { tier } = await seedEvent({ price: 300 });
  const who = await signIn(1);
  const bought = await buy(who, tier, { quantity: 1 });
  const link = (someone) => request(app).post("/api/telegram/checkout-link").set(someone.auth).send({ orderId: bought.body.userTicket._id });
  assert.equal((await link(who)).status, 409);
  await setMode("website");
  assert.equal((await link(await signIn(2))).status, 404);
  await UserModel.updateOne({ _id: who.userId }, { email: "real@example.com" });
  assert.equal((await link(who)).body.url, `https://paysso.test/tickets_home/verify/${bought.body.userTicket._id}`);
});

test("off mode: paid tickets are refused, free ones work", async () => {
  const paid = await seedEvent({ price: 300 });
  const free = await seedEvent();
  await setMode("off");
  const who = await signIn();
  assert.equal((await buy(who, paid.tier, { quantity: 1 })).status, 403);
  assert.equal((await TicketModel.findById(paid.tier._id).lean()).availableQuantity, 10);
  assert.equal((await buy(who, free.tier, { quantity: 1 })).status, 201);
  assert.equal((await verify(who, new mongoose.Types.ObjectId())).status, 403);
});

test("organizers see Telegram instead of the placeholder address", async () => {
  const { default: TicketService } = await import("../service/ticket.service.js");
  const { tier, event } = await seedEvent();
  assert.equal((await buy(await signIn(), tier, { quantity: 1 })).status, 201);
  const [row] = await TicketService.findTickets(String(event.adminId));
  assert.equal(row.customerEmail, "Telegram");
  assert.equal(row.user.email, "Telegram");
  assert.equal(row.customerName, "Abel T");
});
