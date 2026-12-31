import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv, seedEvent } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { getEventMap } = await import("../controllers/eventMap.controller.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { Event } = await import("../models/events.model.js");

const app = express();
app.get("/api/events/:eventId/map", getEventMap);
app.use(errorHandler);

const realFetch = globalThis.fetch;
let asked = [];
let mongo;
before(async () => {
  mongo = await startTestMongo();
  globalThis.fetch = async (url, options) => {
    asked.push(String(url));
    assert.equal(options.redirect, "manual");
    return new Response(null, { status: 302, headers: { location: "https://www.google.com/maps/search/9.01,+38.76" } });
  };
});
after(async () => {
  globalThis.fetch = realFetch;
  await mongo.stop();
});

const mapOf = async (venues) => {
  const { event } = await seedEvent({});
  await Event.collection.updateOne({ _id: event._id }, { $set: { "links.venues": venues } });
  return { event, res: await request(app).get(`/api/events/${event._id}/map?url=https://evil.example`) };
};

test("gives the place behind the organizer's link", async () => {
  const { res } = await mapOf({ name: "Hall", address: "https://maps.app.goo.gl/abc", city: "Addis Ababa" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { success: true, place: "9.01,38.76" });
  assert.deepEqual(asked, ["https://maps.app.goo.gl/abc"]);
});

test("asks nobody when the event has no Google Maps link", async () => {
  asked = [];
  const { res } = await mapOf({ name: "http://127.0.0.1/admin", address: "Bole", city: "Addis Ababa" });
  assert.deepEqual(res.body, { success: true, place: null });
  assert.deepEqual(asked, []);
});

test("a deleted or unknown event is not found", async () => {
  const { event } = await mapOf({ name: "Hall" });
  await Event.collection.updateOne({ _id: event._id }, { $set: { deletedAt: new Date() } });
  for (const id of [event._id, "not-an-id", "64b000000000000000000000"]) {
    assert.equal((await request(app).get(`/api/events/${id}/map`)).status, 404);
  }
});
