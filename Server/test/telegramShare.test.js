import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv, seedEvent } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { shareEvent } = await import("../controllers/telegramShare.controller.js");
const { authenticateTokenMiddleware } = await import("../middlewares/authenticateToken.js");
const { signTelegramToken } = await import("../service/telegramToken.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { Event } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");

const TELEGRAM_ID = "555001";
const HOUR = 3_600_000;

const app = express();
app.use(express.json());
// The real sign-in check, as the mounted route will run it.
app.post("/api/telegram/events/:eventId/share", authenticateTokenMiddleware, shareEvent);
// The handler alone, to reach its own slot check.
app.post(
  "/direct/:eventId",
  (req, _res, next) => {
    req.user = req.body.user;
    next();
  },
  shareEvent,
);
app.use(errorHandler);

// Telegram is faked: nothing in this file leaves the machine.
const realFetch = globalThis.fetch;
let calls = [];
let answers = [];
const accepted = { ok: true, result: { id: "prepared-1", expiration_date: 2_000_000_000 } };
const refused = { ok: false, error_code: 400, description: "Bad Request: WEBPAGE_CURL_FAILED" };

let mongo;
before(async () => {
  mongo = await startTestMongo();
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    const answer = answers.shift() ?? accepted;
    if (answer instanceof Error) throw answer;
    return { status: answer.ok ? 200 : answer.error_code, json: async () => answer };
  };
});
after(async () => {
  globalThis.fetch = realFetch;
  await mongo.stop();
});
beforeEach(async () => {
  calls = [];
  answers = [];
  await Promise.all([TelegramAccount, Event, TicketModel, AdminProfile].map((m) => m.deleteMany({})));
});

async function setup({ price = 500, language = "en", set, unset, ...options } = {}) {
  const seeded = await seedEvent({ price, ...options });
  if (set || unset) {
    await Event.collection.updateOne(
      { _id: seeded.event._id },
      { ...(set && { $set: set }), ...(unset && { $unset: unset }) },
    );
  }
  await TelegramAccount.create({ telegramId: TELEGRAM_ID, organizerUserId: seeded.organizerUserId, language });
  const token = signTelegramToken({
    userId: seeded.organizerUserId,
    role: "admin",
    telegramId: TELEGRAM_ID,
    slot: "organizer",
  });
  return { ...seeded, token };
}

const share = (eventId, token) =>
  request(app).post(`/api/telegram/events/${eventId}/share`).set("Authorization", `Bearer ${token}`).send();

async function shareSeeded(options) {
  const seeded = await setup(options);
  const res = await share(seeded.event._id, seeded.token);
  assert.equal(res.status, 200);
  return { ...seeded, res, sent: calls[0]?.body };
}

const captionOf = (result) => result.caption ?? result.input_message_content.message_text;
const buttonOf = (result) => result.reply_markup.inline_keyboard[0][0];
const visible = (html) => html.replace(/<\/?b>/g, "").replace(/&(#\d+|amp|lt|gt);/g, "x");

test("a paid event is prepared for people, groups and channels", async () => {
  const { res, event, sent } = await shareSeeded();
  const link = `https://t.me/PayssoTestBot/app?startapp=e_${event._id}`;
  assert.deepEqual(Object.keys(res.body).sort(), ["link", "preparedId", "success", "text"]);
  assert.equal(res.body.preparedId, "prepared-1");
  assert.equal(res.body.link, link);
  assert.match(calls[0].url, /\/savePreparedInlineMessage$/);
  assert.equal(sent.user_id, Number(TELEGRAM_ID));
  assert.equal(sent.allow_user_chats, true);
  assert.equal(sent.allow_group_chats, true);
  assert.equal(sent.allow_channel_chats, true);
  assert.equal(sent.result.type, "article");
  assert.equal(sent.result.id, `e_${event._id}`);
  assert.equal(sent.result.input_message_content.parse_mode, "HTML");
  assert.match(captionOf(sent.result), /From 500 ETB/);
  assert.match(captionOf(sent.result), /Hall/);
  assert.deepEqual(buttonOf(sent.result), { text: "Buy ticket", url: link });
  assert.match(res.body.text, /From 500 ETB/);
});

test("the lowest active price is used, not an inactive one", async () => {
  const seeded = await setup({ price: 800 });
  await TicketModel.create([
    { eventId: seeded.event._id, name: "Early", price: 1200, availableQuantity: 1 },
    { eventId: seeded.event._id, name: "Old", price: 100, availableQuantity: 1, isActive: false },
  ]);
  await share(seeded.event._id, seeded.token);
  assert.match(captionOf(calls[0].body.result), /From 800 ETB/);
});

test("a free event says Free and offers to get a ticket", async () => {
  const { res, sent } = await shareSeeded({ price: 0 });
  assert.match(captionOf(sent.result), /Free/);
  assert.equal(buttonOf(sent.result).text, "Get ticket");
  assert.match(res.body.text, /Free/);
});

test("no active ticket type means no price is claimed", async () => {
  const seeded = await setup();
  await TicketModel.deleteMany({});
  await share(seeded.event._id, seeded.token);
  assert.doesNotMatch(captionOf(calls[0].body.result), /Free|ETB/);
  assert.equal(buttonOf(calls[0].body.result).text, "Buy ticket");
});

test("an Amharic organizer gets an Amharic post", async () => {
  const { sent } = await shareSeeded({ language: "am" });
  assert.match(captionOf(sent.result), /500 ብር/);
  assert.equal(buttonOf(sent.result).text, "ትኬት ይግዙ");
});

test("the time is Addis Ababa time", async () => {
  const start = new Date("2031-01-04T16:00:00Z");
  const { sent } = await shareSeeded({
    set: { "dates.start.dateTime": start, "dates.end.dateTime": new Date(start.getTime() + HOUR) },
  });
  assert.match(captionOf(sent.result), /Jan 4.*7:00\sPM/);
});

test("postponed with no new date says so and hides the old date", async () => {
  const { sent } = await shareSeeded({
    set: { "dates.status": { code: "postponed" }, "dates.dateTbd": true, "dates.start.dateTime": new Date("2020-05-05") },
    unset: { "dates.end": "" },
  });
  assert.match(captionOf(sent.result), /Postponed\. New date to be announced/);
  assert.doesNotMatch(captionOf(sent.result), /May 5/);
});

test("postponed with a new date says it is the new date", async () => {
  const { sent } = await shareSeeded({ set: { "dates.status": { code: "postponed" }, "dates.dateTbd": false } });
  assert.match(captionOf(sent.result), /Postponed\. New date: \w{3}, /);
});

test("an event with no date says the date is not set", async () => {
  const { sent } = await shareSeeded({ unset: { dates: "" } });
  assert.match(captionOf(sent.result), /Date to be announced/);
});

test("special characters are escaped in the post and left alone in the plain text", async () => {
  const name = `Tom & "Jerry" <b>Live</b>\n&amp; more`;
  const { res, sent } = await shareSeeded({ set: { name, "links.venues.name": "A<B> Hall" } });
  const caption = captionOf(sent.result);
  assert.match(caption, /^<b>Tom &#38; "Jerry" &#60;b&#62;Live&#60;\/b&#62; &#38;amp; more<\/b>/);
  assert.match(caption, /A&#60;B&#62; Hall/);
  assert.ok(res.body.text.startsWith(`Tom & "Jerry" <b>Live</b> &amp; more\n`));
});

test("very long names, places and descriptions stay within the caption limit", async () => {
  const { sent } = await shareSeeded({
    set: {
      name: "&🎉".repeat(2000),
      desc: "d".repeat(10_000),
      "links.venues.name": "<".repeat(2000),
      pictures: ["https://cdn.example.com/poster.jpg"],
    },
  });
  const { caption, title } = sent.result;
  assert.ok(visible(caption).length <= 1024, "caption too long");
  assert.ok(title.length <= 256);
  assert.match(caption, /^<b>[^]*…<\/b>/);
  assert.doesNotMatch(caption, /&(?!#\d+;)/);
  assert.doesNotMatch(caption, /ddd/);
  assert.equal(caption.isWellFormed(), true);
});

test("a public HTTPS JPEG is sent as a photo post", async () => {
  const picture = "https://cdn.example.com/poster.jpg";
  const { sent, event } = await shareSeeded({ set: { pictures: [picture] } });
  assert.equal(sent.result.type, "photo");
  assert.equal(sent.result.photo_url, picture);
  assert.equal(sent.result.thumbnail_url, picture);
  assert.equal(sent.result.parse_mode, "HTML");
  assert.match(buttonOf(sent.result).url, new RegExp(`startapp=e_${event._id}$`));
});

test("a Cloudinary PNG is asked for as a smaller JPEG", async () => {
  const { sent } = await shareSeeded({
    set: { pictures: ["https://res.cloudinary.com/demo/image/upload/v1/abc.png"] },
  });
  assert.equal(sent.result.type, "photo");
  assert.equal(sent.result.photo_url, "https://res.cloudinary.com/demo/image/upload/f_jpg,q_auto,c_limit,w_1280/v1/abc.png");
});

test("another HTTPS picture format is shown through the link preview", async () => {
  const picture = "https://cdn.example.com/poster.webp";
  const { sent } = await shareSeeded({ set: { pictures: [picture] } });
  assert.equal(sent.result.type, "article");
  assert.deepEqual(sent.result.input_message_content.link_preview_options, {
    url: picture,
    prefer_large_media: true,
    show_above_text: true,
  });
});

for (const [label, pictures] of [
  ["no", []],
  ["an http", ["http://cdn.example.com/a.jpg"]],
  ["a relative", ["/uploads/a.jpg"]],
  ["a protocol-relative", ["//cdn.example.com/a.jpg"]],
  ["a localhost", ["https://localhost/a.jpg"]],
  ["a private address", ["https://192.168.1.4/a.jpg"]],
]) {
  test(`${label} picture gives a text post`, async () => {
    const { sent } = await shareSeeded({ set: { pictures } });
    assert.equal(sent.result.type, "article");
    assert.deepEqual(sent.result.input_message_content.link_preview_options, { is_disabled: true });
    assert.equal(sent.result.thumbnail_url, undefined);
  });
}

test("a refused picture is retried as a text post", async () => {
  answers = [refused];
  const { res } = await shareSeeded({ set: { pictures: ["https://cdn.example.com/a.jpg"] } });
  assert.equal(res.body.preparedId, "prepared-1");
  assert.deepEqual(calls.map((c) => c.body.result.type), ["photo", "article"]);
});

test("Telegram refusing still answers with the link and text", async () => {
  answers = [refused];
  const { res, event } = await shareSeeded();
  assert.equal(res.body.success, true);
  assert.equal(res.body.preparedId, "");
  assert.match(res.body.link, new RegExp(`startapp=e_${event._id}$`));
  assert.match(res.body.text, /500 ETB/);
  assert.equal(calls.length, 1);
});

test("Telegram being unreachable still answers, without a second try", async () => {
  answers = [new Error("network down")];
  const { res } = await shareSeeded({ set: { pictures: ["https://cdn.example.com/a.jpg"] } });
  assert.equal(res.body.preparedId, "");
  assert.equal(calls.length, 1);
});

const refusals = [
  ["unpublished", { set: { status: "draft" } }, /not on sale yet/],
  ["without a status", { unset: { status: "" } }, /not on sale yet/],
  ["cancelled", { set: { status: "cancelled" } }, /cancelled/],
  ["cancelled by its dates", { set: { "dates.status": { code: "cancelled" } } }, /cancelled/],
  ["passed", { startsIn: -48 * HOUR }, /already passed/],
  ["deleted", { set: { deletedAt: new Date() } }, /no longer available/],
];
for (const [label, options, message] of refusals) {
  test(`an event that is ${label} cannot be shared`, async () => {
    const { event, token } = await setup(options);
    const res = await share(event._id, token);
    assert.equal(res.status, 409);
    assert.match(res.body.message, message);
    assert.equal(calls.length, 0);
  });
}

test("another organizer's event cannot be shared", async () => {
  const { token } = await setup();
  const other = await seedEvent();
  const res = await share(other.event._id, token);
  assert.equal(res.status, 403);
  assert.match(res.body.message, /your own events/);
  assert.equal(calls.length, 0);
});

test("an older event stored under the user id still belongs to its organizer", async () => {
  const seeded = await setup();
  await Event.collection.updateOne({ _id: seeded.event._id }, { $set: { adminId: seeded.organizerUserId } });
  assert.equal((await share(seeded.event._id, seeded.token)).status, 200);
});

test("an unknown or malformed event id is not found", async () => {
  const { token, organizerUserId } = await setup();
  assert.equal((await share(new mongoose.Types.ObjectId(), token)).status, 404);
  const user = { id: String(organizerUserId), telegram: { telegramId: TELEGRAM_ID, slot: "organizer" } };
  assert.equal((await request(app).post("/direct/not-an-id").send({ user })).status, 404);
});

async function buyerToken() {
  const userId = new mongoose.Types.ObjectId();
  await TelegramAccount.create({ telegramId: "777002", userId });
  return signTelegramToken({ userId: String(userId), role: "customer", telegramId: "777002", slot: "buyer" });
}

test("a buyer shares any event on sale, as a card that opens that event", async () => {
  const { event } = await setup();
  const res = await share(event._id, await buyerToken());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const { body } = calls[0];
  assert.equal(body.user_id, 777002);
  assert.equal(buttonOf(body.result).url, `https://t.me/PayssoTestBot/app?startapp=e_${event._id}`);
  assert.match(captionOf(body.result), /Opens in Paysso, here in Telegram/);
  assert.match(res.body.text, /Opens in Paysso, here in Telegram/);
});

test("a buyer cannot share a draft or a deleted event", async () => {
  for (const [set, status] of [[{ status: "draft" }, 409], [{ deletedAt: new Date() }, 404]]) {
    await Promise.all([TelegramAccount, Event, TicketModel, AdminProfile].map((m) => m.deleteMany({})));
    const { event } = await setup({ set });
    assert.equal((await share(event._id, await buyerToken())).status, status);
  }
  assert.equal(calls.length, 0);
});

test("sharing needs a Telegram sign-in", async () => {
  const { event, organizerUserId } = await setup();
  const id = String(organizerUserId);
  const res = await request(app).post(`/direct/${event._id}`).send({ user: { id } });
  assert.equal(res.status, 403);
  assert.match(res.body.message, /in Telegram/);
  assert.equal(calls.length, 0);
});

test("the price is the cheapest ticket that can still be bought", async () => {
  const seeded = await setup({ price: 800 });
  await TicketModel.create({ eventId: seeded.event._id, name: "Early", price: 250, availableQuantity: 0 });
  await share(seeded.event._id, seeded.token);
  assert.match(captionOf(calls[0].body.result), /From 800 ETB/);
});

test("a pasted map link is not shared as the place", async () => {
  const venues = { name: "https://maps.app.goo.gl/abc", address: "Around Dembel", city: "Addis Ababa" };
  const { sent } = await shareSeeded({ set: { "links.venues": venues } });
  assert.match(captionOf(sent.result), /Around Dembel, Addis Ababa/);
  assert.doesNotMatch(captionOf(sent.result), /goo\.gl/);
});
