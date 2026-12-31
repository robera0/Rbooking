// Buying, organizing, visit counting and logs with an app token.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { app, request, bearer, login, register, registerOrganizer, answerReceipts, closeRedis, PASSWORD } from "./helpers/appServer.js";
import { startAppDb } from "./helpers/appDb.js";
import { seedEvent } from "./helpers/telegramFixtures.js";

const { UserModel } = await import("../models/user.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { PlatformSetting } = await import("../models/platformSetting.model.js");
const { Event } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { flush } = await import("../service/insightBuffer.service.js");
const { InsightVisit } = await import("../models/insightVisit.model.js");
const { requestLog } = await import("../middlewares/requestLog.js");
const { logEvent } = await import("../utils/logger.js");

let db;
before(async () => (db = await startAppDb()));
after(async () => {
  closeRedis();
  await db.stop();
});
beforeEach(async () => db.reset());

const buyer = async (email) => {
  const { body } = await register(email);
  return bearer(body.token);
};
const organizer = async (email) => bearer((await registerOrganizer(email)).body.token);
const TELEBIRR = { provider: "Telebirr", accountNumber: "0911234567", receiverName: "Abel Tesfaye" };
const draft = () => {
  const start = Date.now() + 72 * 3_600_000;
  return {
    type: "generic",
    name: "Night Market",
    links: JSON.stringify({ venues: { name: "Hall" } }),
    dates: JSON.stringify({ start: { dateTime: new Date(start) }, end: { dateTime: new Date(start + 3_600_000) } }),
    status: "draft",
  };
};
const publish = (auth, id, price) =>
  request(app).patch(`/api/auth/admin/events/${id}`).set(auth)
    .send({ status: "published", priceRanges: JSON.stringify([{ type: "Regular", min: price, capacity: 50, isActive: true }]) });

test("the whole buy flow: reserve, verify, listed, ticket with its QR", async () => {
  const { tier } = await seedEvent({ price: 300 });
  // The Telegram payment setting is not the app's.
  await PlatformSetting.updateOne({ key: "platform" }, { telegramPayment: "off" });
  const auth = await buyer();
  const bought = await request(app).post(`/api/auth/ticket/${tier._id}/purchase`).set(auth).send({ quantity: 2, phone: "+251911223344" });
  assert.equal(bought.status, 201, JSON.stringify(bought.body));
  assert.equal(bought.body.userTicket.status, "pending");
  answerReceipts(600, "APPRCPT1");
  const orderId = bought.body.userTicket._id;
  const paid = await request(app).post(`/api/auth/ticket/${orderId}/verify`).set(auth)
    .send({ receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/DAB1C2D3E4" });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));

  const list = await request(app).get("/api/auth/tickets_home").set(auth);
  assert.equal(list.body.events[0].status, "paid");
  const seats = await request(app).get(`/api/auth/tickets_home/${orderId}/seats`).set(auth);
  assert.equal(seats.body.seats.length, 2);
  assert.equal(list.body.events[0].qrCode.startsWith("data:image/png"), true);

  const other = await buyer("other@example.com");
  assert.equal((await request(app).get(`/api/auth/tickets_home/${orderId}`).set(other)).status, 404);
});

test("wishlist, phone and language", async () => {
  const { event } = await seedEvent();
  const eventId = String(event?._id ?? (await Event.findOne().lean())._id);
  const auth = await buyer();
  await request(app).post("/api/auth/wishlist/add").set(auth).send({ eventId });
  assert.equal((await request(app).get("/api/auth/wishlist").set(auth)).body.wishlist.items.length, 1);

  const changed = await request(app).patch("/api/app/me").set(auth).send({ language: "am", phone: "0911 234 567" });
  assert.equal(changed.body.me.language, "am");
  assert.equal(changed.body.me.phone, "+251911234567");
  assert.equal((await request(app).patch("/api/app/me").set(auth).send({ phone: "" })).body.me.phone, "");
  for (const body of [{}, { language: "fr" }, { phone: { $ne: 1 } }, { role: "admin" }, { notifySales: true }]) {
    assert.equal((await request(app).patch("/api/app/me").set(auth).send(body)).status, 400, JSON.stringify(body));
  }
});

test("organizer sign-up makes a website-like account; details and payment", async () => {
  const made = await registerOrganizer();
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.me.name, "Sara Bekele");
  assert.equal(made.body.me.phone, "+251911234567");
  const user = await UserModel.findOne().lean();
  assert.equal(user.role, "admin");
  const profile = await AdminProfile.findOne().lean();
  assert.equal(profile.organizationName, "Sunrise Events");
  assert.equal(profile.isVerified, false);
  assert.deepEqual(profile.paymentMethods, []);

  const auth = bearer(made.body.token);
  const before = await request(app).get("/api/app/organizer").set(auth);
  assert.equal(before.body.organizer.payable, false);
  assert.equal(before.body.organizer.approval.state, "not_needed");
  const renamed = await request(app).patch("/api/app/organizer").set(auth).send({ organizationName: "New Name" });
  assert.equal(renamed.body.organizer.organizationName, "New Name");
  assert.equal((await request(app).patch("/api/app/organizer").set(auth).send({ isVerified: true })).status, 400);
  const saved = await request(app).put("/api/app/organizer/payment").set(auth).send({ paymentMethods: [TELEBIRR] });
  assert.equal(saved.body.organizer.payable, true);
  assert.equal(saved.body.organizer.paymentMethods[0].receiverName, "Abel");
  assert.equal((await AuditLog.countDocuments({ action: "payment.accounts" })), 1);
});

test("event rules: draft first, and no paid sales without a payment account", async () => {
  const auth = await organizer();
  const direct = await request(app).post("/api/auth/admin/addEvents").set(auth).send({ ...draft(), status: "published" });
  assert.equal(direct.status, 400);
  const added = await request(app).post("/api/auth/admin/addEvents").set(auth).send(draft());
  assert.equal(added.status, 200, JSON.stringify(added.body));
  const id = (await Event.findOne().lean())._id;
  const blocked = await publish(auth, id, 100);
  assert.equal(blocked.status, 400);
  assert.equal(blocked.body.message, "Add a payment account before selling paid tickets");
  await request(app).put("/api/app/organizer/payment").set(auth).send({ paymentMethods: [TELEBIRR] });
  assert.equal((await publish(auth, id, 100)).status, 200);

  const shared = await request(app).post(`/api/app/organizer/events/${id}/share`).set(auth);
  assert.equal(shared.status, 200, JSON.stringify(shared.body));
  assert.match(shared.body.link, /^https:\/\/paysso\.test\/events\//);
  const events = await request(app).get("/api/auth/admin/events").set(auth);
  assert.equal(events.status, 200);
  const stranger = await organizer("two@example.com");
  assert.equal((await request(app).post(`/api/app/organizer/events/${id}/share`).set(stranger)).status, 403);
  assert.ok([403, 404].includes((await publish(stranger, id, 0)).status));

  // A suspended organizer's events stop selling.
  await UserModel.updateOne({ email: "org@example.com" }, { status: "suspended" });
  const tier = await TicketModel.findOne().lean();
  const who = await buyer();
  assert.equal((await request(app).post(`/api/auth/ticket/${tier._id}/purchase`).set(who).send({ quantity: 1 })).status, 409);
});

test("an unapproved Telegram organizer still cannot take an app buyer's money", async () => {
  const owner = await UserModel.create({ email: "tg-org-5@telegram.invalid", role: "admin", password: "x" });
  const { tier } = await seedEvent({ price: 300, userId: owner._id });
  const answer = await request(app).post(`/api/auth/ticket/${tier._id}/purchase`).set(await buyer()).send({ quantity: 1 });
  assert.equal(answer.status, 409);
});

test("visits are counted for an app token, which is not kept", async () => {
  const { body } = await register();
  const user = await UserModel.findOne().lean();
  const batch = {
    v: 1, visitId: "11111111-1111-4111-8111-111111111111", visitorId: "22222222-2222-4222-8222-222222222222",
    surface: "app", isNew: true, sentAt: Date.now(), device: {}, source: {}, items: [{ t: 0, k: "view", page: "tg:/events" }],
    auth: body.token,
  };
  await request(app).post("/api/insights/collect").set("User-Agent", "Mozilla/5.0 (iPhone)")
    .set("Content-Type", "text/plain").send(JSON.stringify(batch));
  await new Promise((resolve) => setTimeout(resolve, 100));
  await flush();
  const visit = await InsightVisit.findOne().lean();
  assert.ok(visit, "no visit stored");
  assert.equal(visit.surface, "app");
  assert.equal(String(visit.userId), String(user._id));
  assert.ok(!JSON.stringify(visit).includes(body.token));
});

test("no token or password reaches a log line", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "app-log-"));
  await UserModel.create({ email: "b@example.com", role: "user", password: await bcrypt.hash(PASSWORD, 4) });
  process.env.LOG_DIR = dir;
  try {
    const logged = express();
    logged.use(requestLog, app);
    const signedIn = await request(logged).post("/api/app/login").send({ email: "b@example.com", password: PASSWORD, slot: "buyer" });
    const { token } = signedIn.body;
    await request(logged).get("/api/app/me").set(bearer(token));
    await request(logged).post(`/api/auth/ticket/${new mongoose.Types.ObjectId()}/verify?token=${token}`).set(bearer(token)).send({ token });
    await request(logged).get("/api/auth/admin/events").set(bearer(token));
    logEvent("info", "test", { note: `failed for ${token}`, error: new Error(`bad ${token}`) });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const text = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("");
    assert.ok(text.includes("/api/app/login"));
    assert.ok(!text.includes(token));
    assert.ok(!text.includes(token.slice(4)));
    assert.ok(!text.includes(PASSWORD));
  } finally {
    delete process.env.LOG_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal((await login("b@example.com")).status, 200);
});
