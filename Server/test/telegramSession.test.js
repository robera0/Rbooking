import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv, initDataFor } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { default: telegramRouter } = await import("../routes/telegram.routes.js");
const { default: ticketRouter } = await import("../routes/ticket.routes.js");
const { default: adminSettingsRouter } = await import("../routes/adminSettings.routes.js");
const { authenticateTokenMiddleware } = await import("../middlewares/authenticateToken.js");
const { googleExchange } = await import("../controllers/auth.controller.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { UserModel } = await import("../models/user.model.js");
const { ProfileModel } = await import("../models/profile.model.js");
const { forgetAccount } = await import("../utils/accountState.js");

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/telegram", telegramRouter);
app.post("/api/auth/google/exchange", googleExchange);
app.get("/probe", authenticateTokenMiddleware, (req, res) => res.json(req.user));
app.use("/api/auth", ticketRouter);
app.use("/api/auth/admin", adminSettingsRouter);
app.use(errorHandler);

let mongo;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all([TelegramAccount.init(), UserModel.init(), ProfileModel.init()]);
});
after(async () => mongo.stop());
beforeEach(async () => {
  await Promise.all([TelegramAccount, UserModel, ProfileModel].map((m) => m.deleteMany({})));
});

const signIn = (id, options) => request(app).post("/api/telegram/session").send({ initData: initDataFor(id, options) });
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

test("signing in creates the buyer once and returns a token", async () => {
  const first = await signIn(42, { startParam: "e_abc", user: { language_code: "am" } });
  assert.equal(first.status, 200);
  assert.equal(first.body.me.name, "Abel T");
  assert.equal(first.body.me.language, "am");
  assert.equal(first.body.startParam, "e_abc");
  assert.equal(first.body.paymentMode, "in_app");
  assert.equal(first.body.siteUrl, "https://paysso.test");
  assert.equal(first.body.eventLinkStart, "https://t.me/PayssoTestBot/app?startapp=e_");
  assert.equal(first.headers["set-cookie"], undefined);
  await signIn(42);
  assert.equal(await UserModel.countDocuments(), 1);
  assert.equal(await TelegramAccount.countDocuments(), 1);
  const user = await UserModel.findOne().lean();
  assert.equal(user.email, "tg-42@telegram.invalid");
  assert.equal(user.role, "user");
  assert.equal((await ProfileModel.findOne().lean()).fullName, "Abel T");
});

test("two first-time requests at once make one account", async () => {
  const answers = await Promise.all([signIn(7), signIn(7), signIn(7), signIn(7)]);
  assert.deepEqual(answers.map((a) => a.status), [200, 200, 200, 200]);
  assert.equal(await UserModel.countDocuments(), 1);
  assert.equal(await TelegramAccount.countDocuments(), 1);
});

test("someone else holding the placeholder address is not signed into", async () => {
  const squatter = await UserModel.create({ email: "tg-9@telegram.invalid", password: "x" });
  const answer = await signIn(9);
  assert.equal(answer.status, 200);
  const account = await TelegramAccount.findOne({ telegramId: "9" }).lean();
  assert.notEqual(String(account.userId), String(squatter._id));
});

test("bad launch data is refused without saying why in detail", async () => {
  const answer = await request(app).post("/api/telegram/session").send({ initData: initDataFor(1, { botToken: "1:x" }) });
  assert.equal(answer.status, 401);
  assert.equal((await request(app).post("/api/telegram/session").send({})).status, 400);
  assert.equal((await request(app).post("/api/telegram/session").send({ initData: "a".repeat(9000) })).status, 400);
  assert.equal((await signIn(1).send({ initData: initDataFor(1), as: "admin" })).status, 400);
  assert.equal(await UserModel.countDocuments(), 0);
});

test("an organizer session needs a connected account", async () => {
  const answer = await request(app).post("/api/telegram/session").send({ initData: initDataFor(3), as: "organizer" });
  assert.equal(answer.status, 403);
});

test("the Telegram token works as a bearer token and nowhere else", async () => {
  const { body } = await signIn(42);
  assert.equal((await request(app).get("/probe").set(bearer(body.token))).status, 403);
  assert.equal((await request(app).get("/api/telegram/me").set(bearer(body.token))).status, 200);
  assert.equal((await request(app).get("/api/auth/tickets_home").set(bearer(body.token))).status, 200);
  assert.equal((await request(app).post("/api/auth/google/exchange").send({ code: body.token })).status, 400);
  assert.notEqual((await request(app).get("/probe").set("Cookie", `accessToken=${body.token}`)).status, 200);
});

test("a website token is refused as a bearer token, with no fall back to the cookie", async () => {
  const website = jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "user" }, process.env.ACCESS_TOKEN_SECRET);
  assert.equal((await request(app).get("/probe").set("Cookie", `accessToken=${website}`)).status, 200);
  assert.equal((await request(app).get("/probe").set(bearer(website))).status, 401);
  const answer = await request(app).get("/probe").set(bearer("junk")).set("Cookie", `accessToken=${website}`);
  assert.equal(answer.status, 401);
  assert.equal((await request(app).get("/probe").set("Authorization", "Bearer ").set("Cookie", `accessToken=${website}`)).status, 401);
});

test("an organizer token is refused on payment settings", async () => {
  await signIn(5);
  const organizer = await UserModel.create({ email: "o@example.com", password: "x", role: "admin" });
  await TelegramAccount.updateOne({ telegramId: "5" }, { organizerUserId: organizer._id });
  const answer = await request(app).post("/api/telegram/session").send({ initData: initDataFor(5), as: "organizer" });
  assert.equal(answer.status, 200);
  const token = bearer(answer.body.token);
  assert.equal((await request(app).put("/api/auth/admin/settings").set(token).send({})).status, 403);
  // Disconnecting stops the token at once.
  await TelegramAccount.updateOne({ telegramId: "5" }, { $unset: { organizerUserId: 1 } });
  assert.equal((await request(app).get("/api/telegram/me").set(token)).status, 401);
});

test("a suspended account is refused at once", async () => {
  const { body } = await signIn(6);
  const account = await TelegramAccount.findOne().lean();
  await UserModel.updateOne({ _id: account.userId }, { status: "suspended" });
  forgetAccount(account.userId);
  assert.equal((await request(app).get("/api/telegram/me").set(bearer(body.token))).status, 403);
  assert.equal((await signIn(6)).status, 403);
});

test("language and sale messages can be changed, and nothing else", async () => {
  const { body } = await signIn(8);
  const change = await request(app).patch("/api/telegram/me").set(bearer(body.token)).send({ language: "am", notifySales: false });
  assert.equal(change.status, 200);
  assert.equal(change.body.me.language, "am");
  assert.equal(change.body.me.notifySales, false);
  for (const bad of [{ language: "fr" }, { userId: "x" }, {}]) {
    assert.equal((await request(app).patch("/api/telegram/me").set(bearer(body.token)).send(bad)).status, 400);
  }
  // A later sign-in keeps the chosen language.
  assert.equal((await signIn(8)).body.me.language, "am");
});

test("with no bot token the routes are not there", async () => {
  const saved = process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_BOT_TOKEN;
  try {
    assert.equal((await signIn(1)).status, 404);
  } finally {
    process.env.TELEGRAM_BOT_TOKEN = saved;
  }
});

test("the webhook needs its secret header", async () => {
  await signIn(11);
  const share = { message: { from: { id: 11 }, chat: { id: 11, type: "private" }, contact: { user_id: 11, phone_number: "251911223344" } } };
  const send = (secret, body) => {
    const call = request(app).post("/api/telegram/webhook");
    return (secret ? call.set("X-Telegram-Bot-Api-Secret-Token", secret) : call).send(body);
  };
  assert.equal((await send(null, share)).status, 401);
  assert.equal((await send("wrong", share)).status, 401);
  assert.equal((await TelegramAccount.findOne().lean()).phone, "");
  assert.equal((await send("webhook-secret-for-tests", share)).status, 200);
  assert.equal((await TelegramAccount.findOne().lean()).phone, "+251911223344");
  // Someone else's contact card is ignored.
  await send("webhook-secret-for-tests", { message: { ...share.message, contact: { user_id: 999, phone_number: "251900000000" } } });
  assert.equal((await TelegramAccount.findOne().lean()).phone, "+251911223344");
});

test("blocking the bot stops messages and unblocking allows them", async () => {
  await signIn(12, { user: { allows_write_to_pm: true } });
  const member = (status) => request(app)
    .post("/api/telegram/webhook")
    .set("X-Telegram-Bot-Api-Secret-Token", "webhook-secret-for-tests")
    .send({ my_chat_member: { from: { id: 12 }, chat: { id: 12, type: "private" }, new_chat_member: { status } } });
  await member("kicked");
  assert.equal((await TelegramAccount.findOne().lean()).canMessage, false);
  await member("member");
  assert.equal((await TelegramAccount.findOne().lean()).canMessage, true);
});
