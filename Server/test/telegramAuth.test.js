import { test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { useTelegramEnv, initDataFor, signInitData, BOT_TOKEN } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { checkInitData } = await import("../utils/telegramInitData.js");
const { signTelegramToken, readTelegramToken } = await import("../service/telegramToken.js");
const { telegramMayCall } = await import("../utils/telegramScope.js");
const { telegramConfig } = await import("../utils/telegramConfig.js");

test("good launch data is accepted", () => {
  const result = checkInitData(initDataFor(42, { startParam: "e_abc", user: { allows_write_to_pm: true, language_code: "am" } }), BOT_TOKEN);
  assert.equal(result.ok, true);
  assert.deepEqual(result.user, { id: "42", firstName: "Abel", lastName: "T", language: "am", canMessage: true });
  assert.equal(result.startParam, "e_abc");
});

test("the signature field is part of what is signed", () => {
  const data = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), signature: "abc", user: JSON.stringify({ id: 1, first_name: "A" }) });
  assert.equal(checkInitData(data, BOT_TOKEN).ok, true);
});

test("changed field, wrong token, missing hash and old data are refused", () => {
  const good = initDataFor(42);
  assert.equal(checkInitData(good.replace("Abel", "Abem"), BOT_TOKEN).reason, "bad_signature");
  assert.equal(checkInitData(initDataFor(42, { botToken: "999:other" }), BOT_TOKEN).reason, "bad_signature");
  assert.equal(checkInitData(good.replace(/&hash=[0-9a-f]+/, ""), BOT_TOKEN).reason, "missing");
  assert.equal(checkInitData(good.replace(/hash=[0-9a-f]+/, "hash=zz"), BOT_TOKEN).reason, "bad_signature");
  assert.equal(checkInitData("", BOT_TOKEN).reason, "missing");
  assert.equal(checkInitData(good, "").reason, "missing");
  const old = initDataFor(42, { authDate: Math.floor(Date.now() / 1000) - 3601 });
  assert.equal(checkInitData(old, BOT_TOKEN).reason, "expired");
  const future = initDataFor(42, { authDate: Math.floor(Date.now() / 1000) + 3600 });
  assert.equal(checkInitData(future, BOT_TOKEN).reason, "expired");
});

test("launch data without a usable user is refused", () => {
  const data = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: "{bad" });
  assert.equal(checkInitData(data, BOT_TOKEN).ok, false);
});

test("tokens use their own secret and lapse after 12 hours", () => {
  const token = signTelegramToken({ userId: "u1", role: "user", telegramId: "42", slot: "buyer" });
  assert.deepEqual(readTelegramToken(token), { id: "u1", role: "user", telegramId: "42", slot: "buyer" });
  const claims = jwt.decode(token);
  assert.equal(claims.exp - claims.iat, 12 * 3600);
  assert.throws(() => jwt.verify(token, process.env.ACCESS_TOKEN_SECRET));
  const website = jwt.sign({ id: "u1", role: "user" }, process.env.ACCESS_TOKEN_SECRET);
  assert.equal(readTelegramToken(website), null);
  assert.equal(readTelegramToken("junk"), null);
});

test("the feature is off without a bot token or with a shared secret", () => {
  assert.equal(telegramConfig().enabled, true);
  assert.equal(telegramConfig({ ...process.env, TELEGRAM_BOT_TOKEN: "" }).enabled, false);
  assert.equal(telegramConfig({ ...process.env, TELEGRAM_TOKEN_SECRET: "" }).enabled, false);
  assert.equal(telegramConfig({ ...process.env, TELEGRAM_TOKEN_SECRET: process.env.ACCESS_TOKEN_SECRET }).enabled, false);
});

test("a fake Telegram server is never honoured in production", () => {
  const env = { ...process.env, TELEGRAM_API_BASE: "http://127.0.0.1:1" };
  assert.equal(telegramConfig(env).apiBase, "http://127.0.0.1:1");
  assert.equal(telegramConfig({ ...env, NODE_ENV: "production" }).apiBase, "https://api.telegram.org");
});

test("a Telegram token only reaches the listed routes", () => {
  const id = "a".repeat(24);
  assert.ok(telegramMayCall("buyer", "POST", `/api/auth/ticket/${id}/purchase`));
  assert.ok(telegramMayCall("buyer", "POST", `/api/auth/ticket/${id}/verify`));
  assert.ok(telegramMayCall("buyer", "GET", "/api/auth/tickets_home"));
  assert.ok(telegramMayCall("buyer", "GET", `/api/auth/tickets_home/${id}/seats/`));
  assert.ok(!telegramMayCall("buyer", "PATCH", "/api/auth/tickets/qr"));
  assert.ok(!telegramMayCall("buyer", "PATCH", `/api/auth/ticket/${id}/status`));
  assert.ok(!telegramMayCall("buyer", "GET", "/api/auth/user"));
  assert.ok(telegramMayCall("organizer", "PATCH", "/api/auth/tickets/qr"));
  assert.ok(telegramMayCall("organizer", "GET", "/api/auth/admin/analytics/sales"));
  assert.ok(!telegramMayCall("organizer", "PUT", "/api/auth/admin/settings"));
  // Editing events is open to organizers since phase 2; nothing else about them.
  assert.ok(telegramMayCall("organizer", "PATCH", `/api/auth/admin/events/${id}`));
  assert.ok(!telegramMayCall("buyer", "PATCH", `/api/auth/admin/events/${id}`));
  assert.ok(!telegramMayCall("organizer", "DELETE", `/api/auth/admin/events/${id}`));
  assert.ok(!telegramMayCall("organizer", "PUT", `/api/auth/admin/events/${id}`));
  assert.ok(!telegramMayCall("organizer", "POST", "/api/auth/admin/door-sale"));
  assert.ok(!telegramMayCall("organizer", "POST", `/api/auth/ticket/${id}/purchase`));
  assert.ok(!telegramMayCall("nobody", "GET", "/api/telegram/me"));
});
