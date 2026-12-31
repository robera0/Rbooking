import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv, initDataFor, seedEvent } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { default: telegramRouter } = await import("../routes/telegram.routes.js");
const { default: ticketRouter } = await import("../routes/ticket.routes.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { UserModel } = await import("../models/user.model.js");
const { ProfileModel } = await import("../models/profile.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { wishlistModel } = await import("../models/wishlist.model.js");
const { notificationModel } = await import("../models/notification.model.js");
const { moveOrders, finishRetiring } = await import("../service/telegramAccount.service.js");
const { forgetLimits } = await import("../service/platformLimits.service.js");
const { forgetAccount } = await import("../utils/accountState.js");

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/telegram", telegramRouter);
app.use("/api/auth", ticketRouter);
app.use(errorHandler);

const PASSWORD = "Test-only-pass-1";
let mongo;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all([TelegramAccount.init(), UserModel.init(), ProfileModel.init()]);
});
after(async () => mongo.stop());
// Website login's limit, raised here and lowered again for the last test.
const loginAttempts = async (value) => {
  await mongoose.connection
    .collection("platformsettings")
    .updateOne({ key: "platform" }, { $set: { "limits.loginAttempts": value } }, { upsert: true });
  forgetLimits();
};
beforeEach(async () => {
  await loginAttempts(500);
  await Promise.all([TelegramAccount, UserModel, ProfileModel, UserTicketModel, wishlistModel, notificationModel].map((m) => m.deleteMany({})));
});

const makeUser = async (email, role = "user", extra = {}) =>
  UserModel.create({ email, role, password: await bcrypt.hash(PASSWORD, 4), ...extra });

const signIn = async (id, as = "buyer") =>
  (await request(app).post("/api/telegram/session").send({ initData: initDataFor(id), as })).body;

const connect = (token, body) =>
  request(app).post("/api/telegram/connect").set("Authorization", `Bearer ${token}`).send(body);
const disconnect = (token, slot) =>
  request(app).delete(`/api/telegram/connect/${slot}`).set("Authorization", `Bearer ${token}`);
const tickets = (token) => request(app).get("/api/auth/tickets_home").set("Authorization", `Bearer ${token}`);

const orderFor = async (userId, n = 1) => {
  const { tier } = await seedEvent();
  return UserTicketModel.create({
    userId,
    ticketId: tier._id,
    orderNo: `T-${new mongoose.Types.ObjectId()}`,
    quantity: n,
    totalAmount: 0,
    status: "paid",
    isVerified: true,
  });
};

test("a wrong password and an unknown email get the same answer and change nothing", async () => {
  await makeUser("buyer@example.com");
  const { token } = await signIn(1);
  const before = await TelegramAccount.findOne({ telegramId: "1" }).lean();
  const wrong = await connect(token, { slot: "buyer", email: "buyer@example.com", password: "nope-nope-1" });
  const unknown = await connect(token, { slot: "buyer", email: "nobody@example.com", password: PASSWORD });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  const after = await TelegramAccount.findOne({ telegramId: "1" }).lean();
  assert.equal(String(after.userId), String(before.userId));
});

test("bad input is refused", async () => {
  const { token } = await signIn(1);
  for (const body of [{}, { slot: "admin", email: "a@b.co", password: "x" }, { slot: "buyer", email: { $ne: null }, password: "x" }]) {
    assert.equal((await connect(token, body)).status, 400);
  }
  assert.equal((await request(app).post("/api/telegram/connect").send({})).status, 401);
});

test("connecting a buyer moves their Telegram orders and retires the temporary user", async () => {
  const real = await makeUser("buyer@example.com");
  const { token } = await signIn(1);
  const temp = (await TelegramAccount.findOne({ telegramId: "1" }).lean()).userId;
  const order = await orderFor(temp);
  await wishlistModel.create({ userId: temp, items: [{ eventId: new mongoose.Types.ObjectId() }] });

  const res = await connect(token, { slot: "buyer", email: " Buyer@Example.com ", password: PASSWORD });
  assert.equal(res.status, 200);
  assert.equal(res.body.me.connected.buyer, "buyer@example.com");
  assert.equal(res.body.organizerToken, "");
  assert.equal(String((await UserTicketModel.findById(order._id)).userId), String(real._id));
  assert.equal((await wishlistModel.findOne({ userId: real._id })).items.length, 1);
  assert.ok((await UserModel.findById(temp)).deletedAt);
  const account = await TelegramAccount.findOne({ telegramId: "1" }).lean();
  assert.equal(String(account.userId), String(real._id));
  assert.equal(account.retiring, undefined);

  // The old token no longer works; the new one sees the order.
  assert.equal((await tickets(token)).status, 401);
  assert.equal((await tickets(res.body.token)).body.events.length, 1);
});

test("connecting merges the notifications of both accounts", async () => {
  const real = await makeUser("notified@example.com");
  const { token } = await signIn(77);
  const { userId } = await TelegramAccount.findOne({ telegramId: "77" }).lean();
  await notificationModel.init();
  await notificationModel.create([
    { userId, notifications: [{ title: "From Telegram", message: "a", type: "event" }] },
    { userId: real._id, notifications: [{ title: "From the website", message: "b", type: "event" }] },
  ]);
  assert.equal((await connect(token, { slot: "buyer", email: "notified@example.com", password: PASSWORD })).status, 200);
  const kept = await notificationModel.find({}).lean();
  assert.equal(kept.length, 1);
  assert.equal(String(kept[0].userId), String(real._id));
  assert.deepEqual(kept[0].notifications.map((n) => n.title).sort(), ["From Telegram", "From the website"]);
});

test("connecting twice moves nothing twice", async () => {
  await makeUser("buyer@example.com");
  const { token } = await signIn(1);
  await orderFor((await TelegramAccount.findOne({ telegramId: "1" }).lean()).userId);
  const first = await connect(token, { slot: "buyer", email: "buyer@example.com", password: PASSWORD });
  const again = await connect(first.body.token, { slot: "buyer", email: "buyer@example.com", password: PASSWORD });
  assert.equal(again.status, 200);
  assert.equal(await UserTicketModel.countDocuments(), 1);
});

test("an interrupted connection is finished at the next sign-in", async () => {
  const real = await makeUser("buyer@example.com");
  await signIn(1);
  const temp = (await TelegramAccount.findOne({ telegramId: "1" }).lean()).userId;
  const order = await orderFor(temp);
  // Stopped right after the slot was repointed.
  await TelegramAccount.updateOne({ telegramId: "1" }, { $set: { userId: real._id, retiring: temp } });
  await signIn(1);
  assert.equal(String((await UserTicketModel.findById(order._id)).userId), String(real._id));
  assert.ok((await UserModel.findById(temp)).deletedAt);
});

test("only a placeholder account is ever moved from or retired", async () => {
  const first = await makeUser("first@example.com");
  const second = await makeUser("second@example.com");
  const order = await orderFor(first._id);
  assert.equal(await moveOrders(first._id, second._id), 0);
  assert.equal(String((await UserTicketModel.findById(order._id)).userId), String(first._id));

  await TelegramAccount.create({ telegramId: "9", userId: second._id, retiring: first._id });
  await finishRetiring(await TelegramAccount.findOne({ telegramId: "9" }).lean());
  assert.equal((await UserModel.findById(first._id)).deletedAt, null);
});

test("switching from one real account to another leaves the first untouched", async () => {
  const first = await makeUser("first@example.com");
  await makeUser("second@example.com");
  const { token } = await signIn(1);
  const res = await connect(token, { slot: "buyer", email: "first@example.com", password: PASSWORD });
  const order = await orderFor(first._id);
  const moved = await connect(res.body.token, { slot: "buyer", email: "second@example.com", password: PASSWORD });
  assert.equal(moved.status, 200);
  assert.equal(String((await UserTicketModel.findById(order._id)).userId), String(first._id));
  assert.equal((await UserModel.findById(first._id)).deletedAt, null);
});

test("a buyer account belongs to one Telegram person, an organizer account may have several", async () => {
  await makeUser("buyer@example.com");
  await makeUser("org@example.com", "admin");
  const one = await signIn(1);
  const two = await signIn(2);
  assert.equal((await connect(one.token, { slot: "buyer", email: "buyer@example.com", password: PASSWORD })).status, 200);
  assert.equal((await connect(two.token, { slot: "buyer", email: "buyer@example.com", password: PASSWORD })).status, 409);
  const org = { slot: "organizer", email: "org@example.com", password: PASSWORD };
  const again = await signIn(1);
  assert.equal((await connect(again.token, org)).status, 200);
  assert.equal((await connect(two.token, org)).status, 200);
});

test("each slot takes only its own role", async () => {
  await makeUser("buyer@example.com");
  await makeUser("org@example.com", "admin");
  await makeUser("boss@example.com", "super_admin");
  const { token } = await signIn(1);
  for (const [slot, email] of [["organizer", "buyer@example.com"], ["buyer", "org@example.com"], ["organizer", "boss@example.com"]]) {
    assert.equal((await connect(token, { slot, email, password: PASSWORD })).status, 409, `${slot} ${email}`);
  }
});

test("a suspended or deleted account is refused", async () => {
  await makeUser("bad@example.com", "user", { status: "suspended" });
  await makeUser("gone@example.com", "user", { deletedAt: new Date() });
  const { token } = await signIn(1);
  for (const email of ["bad@example.com", "gone@example.com"]) {
    assert.equal((await connect(token, { slot: "buyer", email, password: PASSWORD })).status, 403);
  }
});

test("an organizer connection gives a token, and disconnecting stops it at once", async () => {
  const organizer = await makeUser("org@example.com", "admin");
  forgetAccount(organizer._id);
  const { token, organizerToken } = await signIn(1);
  assert.equal(organizerToken, "");
  const res = await connect(token, { slot: "organizer", email: "org@example.com", password: PASSWORD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.me.connected.organizer, true);
  assert.ok(res.body.organizerToken);
  assert.ok((await signIn(1)).organizerToken);

  const me = () => request(app).get("/api/telegram/me").set("Authorization", `Bearer ${res.body.organizerToken}`);
  assert.equal((await me()).status, 200);
  // The organizer token cannot manage connections.
  assert.equal((await disconnect(res.body.organizerToken, "organizer")).status, 403);
  const gone = await disconnect(token, "organizer");
  assert.equal(gone.status, 200);
  assert.equal(gone.body.organizerToken, "");
  assert.equal((await me()).status, 401);
});

test("disconnecting a buyer gives a fresh account and leaves the orders", async () => {
  const real = await makeUser("buyer@example.com");
  const { token } = await signIn(1);
  const connected = await connect(token, { slot: "buyer", email: "buyer@example.com", password: PASSWORD });
  assert.equal(connected.status, 200, JSON.stringify(connected.body));
  const order = await orderFor(real._id);
  const res = await disconnect(connected.body.token, "buyer");
  assert.equal(res.status, 200);
  assert.equal(res.body.me.connected.buyer, "");
  assert.equal((await tickets(res.body.token)).body.events.length, 0);
  assert.equal(String((await UserTicketModel.findById(order._id)).userId), String(real._id));
  assert.equal((await disconnect(res.body.token, "nothing")).status, 403);
});

// Last: it uses up this address's login attempts.
test("password attempts are limited", async () => {
  const { token } = await signIn(3);
  await loginAttempts(5);
  let last;
  for (let attempt = 0; attempt < 60 && last !== 429; attempt += 1) {
    last = (await connect(token, { slot: "buyer", email: "x@example.com", password: "nope" })).status;
  }
  assert.equal(last, 429);
});
