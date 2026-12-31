import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv, seedEvent } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { queueMessage, sendDueMessages } = await import("../service/telegramOutbox.service.js");
const { queueReminders, eventPostponed } = await import("../service/telegramNotify.service.js");
const { cancelEventSales } = await import("../service/eventCancellation.service.js");
const { callTelegram } = await import("../service/telegramApi.service.js");
const { postponementChanged } = await import("../utils/postponement.js");
const { renderMessage } = await import("../utils/telegramText.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { TelegramMessage } = await import("../models/telegramMessage.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { Event } = await import("../models/events.model.js");
const { sendEmail } = await import("../utils/sendEmail.js");

const HOUR = 3_600_000;
let mongo;
let n = 0;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all([TelegramAccount.init(), TelegramMessage.init()]);
});
after(async () => mongo.stop());
beforeEach(async () => {
  await Promise.all([TelegramAccount, TelegramMessage, UserTicketModel, TicketModel, Event].map((m) => m.deleteMany({})));
});

const person = (telegramId, extra = {}) =>
  TelegramAccount.create({ telegramId, userId: new mongoose.Types.ObjectId(), ...extra });
const queue = (telegramId, key = `k${++n}`) =>
  queueMessage({ telegramId, kind: "confirmed", dedupeKey: key, payload: { eventName: "Jazz", quantity: 1 } });
const holding = (account, tier, { status = "paid", boughtAgo = 48 * HOUR } = {}) =>
  UserTicketModel.create({
    userId: account.userId,
    ticketId: tier._id,
    orderNo: `ORD-${++n}`,
    isVerified: status === "paid",
    quantity: 1,
    totalAmount: 0,
    status,
    purchasedAt: new Date(Date.now() - boughtAgo),
  });
const rows = () => TelegramMessage.find().sort({ telegramId: 1 }).lean();
const ok = async () => ({ ok: true });

test("the same news is queued once", async () => {
  assert.equal(await queue("1", "same"), true);
  assert.equal(await queue("1", "same"), false);
  const both = await Promise.all([queue("1", "race"), queue("1", "race")]);
  assert.equal(both.filter(Boolean).length, 1);
  assert.equal((await rows()).length, 2);
});

test("due messages are sent in the person's language with a button", async () => {
  await person("1", { language: "am" });
  await queue("1");
  const sent = [];
  const result = await sendDueMessages(new Date(), 10, { gapMs: 0, call: async (method, body) => (sent.push([method, body]), { ok: true }) });
  assert.deepEqual(result, { sent: 1, failed: 0 });
  assert.equal(sent[0][0], "sendMessage");
  assert.equal(sent[0][1].chat_id, "1");
  assert.match(sent[0][1].text, /ትኬትዎ ተረጋግጧል/);
  assert.deepEqual(sent[0][1].reply_markup.inline_keyboard[0][0].web_app, { url: "https://paysso.test/telegram.html?open=tickets" });
  assert.equal((await rows())[0].status, "sent");
});

test("a message not yet due waits", async () => {
  await person("1");
  await queueMessage({ telegramId: "1", kind: "confirmed", dedupeKey: "later", payload: {}, sendAfter: new Date(Date.now() + HOUR) });
  assert.deepEqual(await sendDueMessages(new Date(), 10, { call: ok, gapMs: 0 }), { sent: 0, failed: 0 });
});

test("slow down delays and stops the run", async () => {
  await person("1");
  await person("2");
  await queue("1");
  await queue("2");
  const call = mock.fn(async () => ({ ok: false, code: 429, retryAfter: 90, blocked: false }));
  const now = new Date();
  await sendDueMessages(now, 10, { call, gapMs: 0 });
  assert.equal(call.mock.callCount(), 1);
  const delayed = (await rows()).find((r) => r.sendAfter > now);
  assert.equal(delayed.status, "queued");
  assert.equal(delayed.attempts, 0);
  assert.equal(delayed.sendAfter.getTime(), now.getTime() + 90_000);
});

test("blocked stops every message for that person", async () => {
  await person("1");
  await queue("1");
  await queue("1");
  const call = mock.fn(async () => ({ ok: false, code: 403, blocked: true }));
  await sendDueMessages(new Date(), 10, { call, gapMs: 0 });
  assert.equal(call.mock.callCount(), 1);
  assert.deepEqual((await rows()).map((r) => r.status), ["stopped", "stopped"]);
  assert.equal((await TelegramAccount.findOne().lean()).canMessage, false);
  await queue("1");
  await sendDueMessages(new Date(), 10, { call, gapMs: 0 });
  assert.equal(call.mock.callCount(), 1);
});

test("other failures are retried five times", async () => {
  await person("1");
  await queue("1");
  const call = mock.fn(async () => ({ ok: false, code: 500, blocked: false }));
  for (let run = 0; run < 7; run += 1) {
    await sendDueMessages(new Date(Date.now() + run * HOUR), 10, { call, gapMs: 0 });
  }
  assert.equal(call.mock.callCount(), 5);
  assert.equal((await rows())[0].status, "failed");
});

test("two workers never send the same message", async () => {
  await person("1");
  for (let i = 0; i < 6; i += 1) await queue("1");
  const call = mock.fn(async () => (await new Promise((r) => setTimeout(r, 5)), { ok: true }));
  await Promise.all([
    sendDueMessages(new Date(), 10, { call, gapMs: 0 }),
    sendDueMessages(new Date(), 10, { call, gapMs: 0 }),
  ]);
  assert.equal(call.mock.callCount(), 6);
});

test("the Telegram call reports slow down and blocked", async () => {
  const replies = [
    { ok: true, result: { message_id: 1 } },
    { ok: false, error_code: 429, parameters: { retry_after: 7 } },
    { ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" },
  ];
  const paths = [];
  const server = http.createServer((req, res) => {
    paths.push(req.url);
    res.end(JSON.stringify(replies.shift()));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.TELEGRAM_API_BASE = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await callTelegram("sendMessage", {})).ok, true);
    assert.deepEqual(await callTelegram("sendMessage", {}), { ok: false, code: 429, retryAfter: 7, blocked: false });
    assert.deepEqual(await callTelegram("sendMessage", {}), { ok: false, code: 403, blocked: true });
    assert.match(paths[0], /^\/bot123456:.*\/sendMessage$/);
    await new Promise((resolve) => server.close(resolve));
    assert.deepEqual(await callTelegram("sendMessage", {}), { ok: false, code: 0, blocked: false });
  } finally {
    delete process.env.TELEGRAM_API_BASE;
    server.close();
  }
});

test("a day before: one reminder, for people who bought earlier", async () => {
  const { tier } = await seedEvent({ startsIn: 23 * HOUR });
  const [early, late, refunded] = await Promise.all([person("1"), person("2"), person("3")]);
  await holding(early, tier);
  await holding(late, tier, { boughtAgo: 0 });
  await holding(refunded, tier, { status: "refunded" });
  await queueReminders(new Date());
  await queueReminders(new Date());
  assert.deepEqual((await rows()).map((r) => `${r.kind}:${r.telegramId}`), ["reminder:1"]);
});

test("no reminder when the event is far off, cancelled or has no date", async () => {
  const far = await seedEvent({ startsIn: 48 * HOUR });
  const cancelled = await seedEvent({ startsIn: 12 * HOUR });
  const unset = await seedEvent({ startsIn: 12 * HOUR });
  await Event.updateOne({ _id: cancelled.event._id }, { status: "cancelled" });
  await Event.updateOne({ _id: unset.event._id }, { "dates.status.code": "postponed", "dates.dateTbd": true });
  const account = await person("1");
  for (const { tier } of [far, cancelled, unset]) await holding(account, tier);
  await queueReminders(new Date());
  assert.equal((await rows()).length, 0);
});

test("postponing tells each holder once; an unchanged date is not news", async () => {
  const { event, tier } = await seedEvent();
  const a = await person("1");
  await holding(a, tier);
  await holding(a, tier);
  await holding(await person("2"), tier, { status: "refunded" });
  await eventPostponed(event);
  await eventPostponed(event);
  assert.deepEqual((await rows()).map((r) => `${r.kind}:${r.telegramId}`), ["postponed:1"]);

  const at = (day, extra = {}) => ({ status: { code: "postponed" }, start: { dateTime: new Date(`2027-01-${day}T16:00:00Z`) }, ...extra });
  assert.equal(postponementChanged({ status: { code: "onsale" } }, at("10")), true);
  assert.equal(postponementChanged(at("10"), at("10")), false);
  assert.equal(postponementChanged(at("10"), at("17")), true);
  assert.equal(postponementChanged(at("10", { dateTbd: true }), at("17")), true);
  assert.equal(postponementChanged(at("10", { dateTbd: true }), at("10", { dateTbd: true })), false);
  assert.equal(postponementChanged(at("10"), { status: { code: "onsale" } }), false);
});

test("cancelling tells everyone holding a ticket", async () => {
  const { event, tier } = await seedEvent();
  await holding(await person("1"), tier);
  await holding(await person("2"), tier, { status: "pending" });
  await cancelEventSales(event);
  await cancelEventSales(event);
  assert.deepEqual((await rows()).map((r) => `${r.kind}:${r.telegramId}`), ["cancelled:1", "cancelled:2"]);
});

test("wording escapes event names and handles a date not set", () => {
  assert.match(renderMessage("cancelled", "en", { eventName: "A <b> & C" }).text, /A &#60;b&#62; &#38; C/);
  assert.match(renderMessage("postponed", "en", { eventName: "X", start: null }).text, /to be announced/);
  assert.match(renderMessage("postponed", "en", { eventName: "X", start: "2027-01-16T16:00:00Z" }).text, /Jan 16, 7:00/);
  assert.equal(renderMessage("sold", "en", { eventName: "X", amount: 0, quantity: 1, tierName: "R" }).button, null);
});

test("no email is attempted to an .invalid address", async () => {
  const log = mock.method(console, "log", () => {});
  try {
    await sendEmail({ to: "tg-1@telegram.invalid", subject: "s", html: "h" });
    assert.equal(log.mock.callCount(), 0);
  } finally {
    log.mock.restore();
  }
});
