// Each test repeats an attack from the security review of 2026-12-24.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import express from "express";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { startTestMongo } from "./helpers/testMongo.js";
import { seedEvent, initDataFor } from "./helpers/telegramFixtures.js";
import { addDraft, app, bearer, newOrganizer, oid, patchEvent, request, signIn, tier } from "./helpers/organizerApp.js";

const { default: ticketRouter } = await import("../routes/ticket.routes.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { oneTelegramSaveAtATime } = await import("../middlewares/oneSaveAtATime.js");
const { discardLeftoverUploads } = await import("../middlewares/discardLeftoverUploads.js");
const { endTelegramAccess } = await import("../service/telegramAccount.service.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { UserModel } = await import("../models/user.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { cleanReceiptUrl } = await import("../utils/receiptUrl.js");

const all = express();
all.use(express.json());
all.use("/api/auth", ticketRouter);
all.use(app);
all.use(errorHandler);

let mongo;
before(async () => {
  mongo = await startTestMongo();
  await TelegramAccount.init();
});
after(async () => mongo.stop());
let person = 9000;
beforeEach(() => (person += 10));

test("a scan code that is not text cannot reach another organizer's ticket", async () => {
  const theirs = await seedEvent({ price: 500 });
  const victim = await UserTicketModel.create({
    userId: oid(), ticketId: theirs.tier._id, ticketType: "Regular", quantity: 1, orderNo: `ORD-zz${person}`,
    isVerified: true, status: "paid", totalAmount: 500, phone: "+251911000001", expiresAt: new Date(),
  });
  const attacker = await newOrganizer(person);
  const draft = (await addDraft(bearer(attacker.organizer))).body.event;
  await patchEvent(bearer(attacker.organizer), draft._id, { status: "published", priceRanges: [tier(0)] });
  const free = await TicketModel.findOne({ eventId: draft._id }).lean();
  const bought = await request(all).post(`/api/auth/ticket/${free._id}/purchase`).set(bearer(attacker.buyer)).send({ quantity: 1 });
  const own = bought.body.userTicket.orderNo;
  const scan = (token) => request(all).patch("/api/auth/tickets/qr").set(bearer(attacker.organizer)).send({ userTicketId: "x", token });

  assert.equal((await scan(own)).status, 200, "their own ticket still scans");
  for (const token of [{ $gte: own }, { $in: [own, victim.orderNo] }, { $ne: "" }, [victim.orderNo]]) {
    assert.equal((await scan(token)).status, 400);
  }
  assert.equal((await scan(victim.orderNo)).status, 403);
  assert.equal((await UserTicketModel.findById(victim._id).lean()).checked.checkedIn, false);
});

const fakeSave = (userId, eventId = "e1") => {
  const res = Object.assign(new EventEmitter(), { destroyed: false });
  const save = { res, started: false };
  oneTelegramSaveAtATime({ user: { id: userId, telegram: {} }, params: { eventId } }, res, () => (save.started = true));
  return { ...save, get started() { return save.started; }, end: () => { res.destroyed = true; res.emit("close"); } };
};
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a save whose sender is already gone does not block the next one", async () => {
  const gone = Object.assign(new EventEmitter(), { destroyed: true });
  let ran = false;
  oneTelegramSaveAtATime({ user: { id: "a", telegram: {} }, params: { eventId: "gone" } }, gone, () => (ran = true));
  const next = fakeSave("a", "gone");
  await settle();
  assert.equal(ran, false);
  assert.equal(next.started, true);
  next.end();
});

test("another person's saves do not hold up the owner's, but their own still wait in turn", async () => {
  const stranger = fakeSave("stranger");
  const first = fakeSave("owner");
  const second = fakeSave("owner");
  const third = fakeSave("owner");
  await settle();
  assert.deepEqual([stranger.started, first.started, second.started], [true, true, false]);
  // Gives up while waiting: it never runs, and the third one still waits.
  second.end();
  await settle();
  assert.deepEqual([second.started, third.started], [false, false]);
  first.end();
  await settle();
  assert.deepEqual([second.started, third.started], [false, true]);
  [stranger, third].forEach((save) => save.end());
});

test("a new password ends access through Telegram, but not to an account made there", async () => {
  const real = await UserModel.create({ email: `o${person}@x.test`, password: "x", role: "admin" });
  const buyer = await UserModel.create({ email: `b${person}@x.test`, password: "x", role: "user" });
  const made = await newOrganizer(person);
  await signIn(person + 1);
  const read = (id) => TelegramAccount.findOne({ telegramId: String(id) }).lean();
  const own = (await read(person)).ownOrganizerId;
  await TelegramAccount.updateOne({ telegramId: String(person) }, { $set: { organizerUserId: real._id } });
  await TelegramAccount.updateOne({ telegramId: String(person + 1) }, { $set: { organizerUserId: real._id, userId: buyer._id } });

  await endTelegramAccess(real._id);
  await endTelegramAccess(buyer._id);
  assert.equal(String((await read(person)).organizerUserId), String(own), "back to the one made in Telegram");
  const other = await read(person + 1);
  assert.equal(other.organizerUserId, undefined);
  assert.notEqual(String(other.userId), String(buyer._id));
  assert.ok((await signIn(person + 1)).token, "the person can still open the app");
  assert.ok(made.organizer);
  await endTelegramAccess(own);
  assert.equal(String((await read(person)).organizerUserId), String(own));
});

test("an account that became super admin gets no token in Telegram", async () => {
  await newOrganizer(person);
  const { organizerUserId } = await TelegramAccount.findOne({ telegramId: String(person) }).lean();
  await UserModel.updateOne({ _id: organizerUserId }, { role: "super_admin" });
  const session = await request(app).post("/api/telegram/session").send({ initData: initDataFor(person), as: "buyer" });
  assert.equal(session.status, 200);
  assert.equal(session.body.organizerToken, "");
});

test("an event type sent twice is refused, not an error", async () => {
  const { organizer } = await newOrganizer(person);
  assert.equal((await addDraft(bearer(organizer), { type: ["generic", "generic"] })).status, 400);
  const { event } = (await addDraft(bearer(organizer))).body;
  assert.equal((await patchEvent(bearer(organizer), event._id, { type: ["generic", "generic"] })).status, 400);
});

test("pictures left behind by a failed save are removed", async () => {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), "rbooking-up-")), "a.jpg");
  writeFileSync(file, "x");
  const res = new EventEmitter();
  discardLeftoverUploads({ files: [{ path: file }] }, res, () => {});
  res.emit("close");
  for (let i = 0; i < 50 && existsSync(file); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(existsSync(file), false);
});

test("only Telebirr's own receipt pages are looked up", () => {
  const real = "https://transactioninfo.ethiotelecom.et/receipt/ABC123";
  assert.equal(cleanReceiptUrl(real), real);
  for (const fake of ["https://evil.test/receipt/ABC123", "https://ethiotelecom.et.evil.test/receipt/A", "https://notethiotelecom.et/receipt/A", "https://ethiotelecom.et@evil.test/receipt/A"]) {
    assert.equal(cleanReceiptUrl(fake), null, fake);
  }
});
