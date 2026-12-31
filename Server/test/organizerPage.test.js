// GET /api/organizers/:id, plus the event answers that changed with it.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import eventRouter from "../routes/event.routes.js";
import errorHandler from "../errors/errorHandler.js";
import { clearEventsCache } from "../config/redis.js";
import { wrongReceiverMessage } from "../service/receiver.service.js";
import { anySpacing } from "../utils/escapeRegex.js";

let mongo;
let server;
let base;
let profile;

before(async () => {
  mongo = await startTestMongo();
  const app = express().use(express.json(), cookieParser()).use("/api", eventRouter).use(errorHandler);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  await mongo.stop();
});

const day = (n) => ({ dateTime: new Date(Date.now() + n * 86400000) });
const make = (extra) =>
  Event.create({ type: "generic", adminId: profile._id, name: "E", status: "published", dates: { start: day(5), end: day(6) }, links: { venues: { name: "Hall" } }, ...extra });
const get = async (path) => {
  const res = await fetch(`${base}${path}`);
  return { ...(await res.json()), status: res.status };
};

beforeEach(async () => {
  await clearEventsCache();
  await Promise.all([Event, TicketModel, AdminProfile].map((m) => m.deleteMany({})));
  profile = await AdminProfile.create({
    userId: new mongoose.Types.ObjectId(), firstName: "Secretfirst", lastName: "Secretlast", phone: "0911000000", email: "secret@example.test",
    organizationName: "Test Org", paymentMethods: [{ provider: "Telebirr", accountNumber: "0922000000", receiverName: "Secretname" }],
  });
});

test("shows public events, soonest first, then past ones, and nothing private", async () => {
  await make({ name: "Later", dates: { start: day(9), end: day(10) } });
  const soon = await make({ name: "Soon" });
  await make({ name: "Old", dates: { start: day(-9), end: day(-8) }, adminId: profile.userId });
  await make({ name: "Draft", status: "draft" });
  await make({ name: "Gone", deletedAt: new Date() });
  await TicketModel.create({ eventId: soon._id, name: "Regular", price: 100, totalQuantity: 57, availableQuantity: 41 });
  const { status, organizer } = await get(`/organizers/${profile._id}`);
  assert.equal(status, 200);
  assert.deepEqual(organizer.upcoming.map((e) => e.name), ["Soon", "Later"]);
  assert.deepEqual(organizer.past.map((e) => e.name), ["Old"]);
  assert.equal(organizer.upcoming[0].tickets[0].price, 100);
  for (const secret of ["Secret", "secret@", "0911000000", "0922000000", "Draft", "Gone"]) assert.ok(!JSON.stringify(organizer).includes(secret), secret);
});

test("no page for a wrong id, an unknown one, or somebody with nothing public", async () => {
  await make({ status: "draft" });
  for (const id of ["abc", String(new mongoose.Types.ObjectId()), String(profile._id)]) assert.equal((await get(`/organizers/${id}`)).status, 404, id);
});

test("a link to a removed ticket type still opens the event", async () => {
  const event = await make({});
  const left = await TicketModel.create({ eventId: event._id, name: "Regular", price: 100, totalQuantity: 5, availableQuantity: 5 });
  const out = await get(`/events/${event._id}/tickets/${new mongoose.Types.ObjectId()}`);
  assert.equal(out.status, 200);
  assert.equal(out.ticket._id, String(left._id));
});

test("search finds a film named only in the text, and words spaced differently", async () => {
  await make({ name: "Open Air Cinema", desc: "Movie: The Grinch" });
  await make({ name: "ROAD TO AVENGERS DOOMS DAY" });
  const names = async (q) => (await get(`/events?search=${encodeURIComponent(q)}`)).events.map((e) => e.name);
  assert.deepEqual(await names("the grinch"), ["Open Air Cinema"]);
  assert.deepEqual(await names("avengers doomsday"), ["ROAD TO AVENGERS DOOMS DAY"]);
  assert.deepEqual(await names("(("), []);
  assert.equal(anySpacing("a (b"), "a\\s*\\(\\s*b");
});

test("a refused receipt says whose account it went to", () => {
  const message = wrongReceiverMessage("aseteway belachew", ["Asteway"]);
  assert.match(message, /"aseteway belachew".*"Asteway".*Do not pay again/);
});
