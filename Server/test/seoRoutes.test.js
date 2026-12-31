import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { createSeoRouter } from "../routes/seo.routes.js";
import { clearSeoCache, createTtlCache } from "../service/seo.service.js";

let server;
let base;
let mongo;
let live;

const listen = async (router) => {
  const app = express();
  app.use("/api/seo", router);
  const made = http.createServer(app);
  await new Promise((resolve) => made.listen(0, "127.0.0.1", resolve));
  return { made, url: `http://127.0.0.1:${made.address().port}/api/seo` };
};

before(async () => {
  mongo = await startTestMongo();
  ({ made: server, url: base } = await listen(createSeoRouter()));
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongo.stop();
});

const day = (n) => new Date(Date.now() + n * 86400000);
const make = (adminId, extra) =>
  Event.create({ type: "generic", adminId, name: "Zed Night", status: "published", dates: { start: { dateTime: day(30) } }, links: { venues: { name: "Test Hall" } }, ...extra });

beforeEach(async () => {
  clearSeoCache();
  await Promise.all([Event, TicketModel, AdminProfile].map((m) => m.deleteMany({})));
  const profile = await AdminProfile.create({
    userId: new mongoose.Types.ObjectId(), firstName: "Privatefirst", lastName: "Privatelast", phone: "0911000000", email: "private@example.test",
    organizationName: "Test Org", paymentMethods: [{ provider: "Telebirr", accountNumber: "0922000000", receiverName: "Privatereceiver" }],
  });
  live = await make(profile._id);
  await TicketModel.create({ eventId: live._id, name: "Regular", price: 100, totalQuantity: 57, availableQuantity: 41 });
  await make(profile._id, { name: "Hidden Draft", status: "draft" });
  await make(profile._id, { name: "Hidden Deleted", deletedAt: new Date() });
});

const page = async (path) => {
  const res = await fetch(`${base}/page?path=${encodeURIComponent(path)}`);
  return { http: res.status, ...(await res.json()) };
};

test("a published event is described, with nothing private", async () => {
  const out = await page(`/events/${live._id}`);
  assert.deepEqual([out.http, out.status], [200, 200]);
  assert.match(out.canonical, new RegExp(`/events/zed-night-by-test-org-${live._id}$`));
  for (const secret of ["Private", "private@", "0911000000", "0922000000", "57", "41"]) assert.ok(!JSON.stringify(out).replaceAll(String(live._id), "").replace(/\d{4}-\d\d-\d\d[^"\\]*/g, "").includes(secret), secret);
});

test("drafts, deleted and unknown events and addresses answer 404 noindex", async () => {
  const others = await Event.find({ name: /Hidden/ }).lean();
  for (const path of [...others.map((e) => `/events/${e._id}`), `/events/${new mongoose.Types.ObjectId()}`, "/wp-admin"]) {
    const out = await page(path);
    assert.deepEqual([out.status, out.robots], [404, "noindex"], path);
    assert.ok(!JSON.stringify(out).includes("Hidden"));
  }
});

test("lists and sitemap hold only public events", async () => {
  const home = await page("/");
  assert.equal(home.body.links.length, 1);
  const res = await fetch(`${base}/sitemap.xml`);
  assert.match(res.headers.get("content-type"), /application\/xml/);
  const xml = await res.text();
  assert.equal((xml.match(/<url>/g) || []).length, 7);
  assert.match(xml, /organizers\/test-org-[a-f0-9]{24}</);
  assert.ok(xml.includes(`zed-night-by-test-org-${live._id}`));
  assert.ok(!xml.includes("hidden"));
});

test("an organizer's page lists only public events and nothing private", async () => {
  const out = await page(`/organizers/any-words-${live.adminId}`);
  assert.equal(out.status, 200);
  assert.match(out.title, /^Test Org/);
  assert.deepEqual(out.body.links.map((l) => l.text), ["Zed Night"]);
  for (const secret of ["Private", "private@", "0911000000", "0922000000", "Hidden"]) assert.ok(!JSON.stringify(out).includes(secret), secret);
  const data = JSON.parse((await page(`/events/${live._id}`)).jsonLd)[0];
  assert.equal(data.organizer.url, out.canonical);
  await Event.updateMany({}, { status: "draft" });
  clearSeoCache();
  assert.equal((await page(`/organizers/${live.adminId}`)).status, 404);
});

test("answers are kept for a while", async () => {
  const first = await page(`/events/${live._id}`);
  await Event.updateOne({ _id: live._id }, { name: "Renamed" });
  assert.equal((await page(`/events/other-words-${live._id}`)).title, first.title);
});

test("the memory cache expires, is bounded and forgets failures", async () => {
  let now = 0;
  let loads = 0;
  const cache = createTtlCache({ ttlMs: 10, max: 2, now: () => now });
  const load = () => Promise.resolve(++loads);
  assert.equal(await cache.get("a", load), 1);
  assert.equal(await cache.get("a", load), 1);
  now = 11;
  assert.equal(await cache.get("a", load), 2);
  await cache.get("b", load);
  await cache.get("c", load);
  assert.equal(cache.size(), 2);
  await assert.rejects(cache.get("d", () => Promise.reject(new Error("down"))));
  assert.equal(await cache.get("d", () => Promise.resolve("up")), "up");
});

test("requests are limited per address", async () => {
  const { made, url } = await listen(createSeoRouter({ limit: 2 }));
  const codes = [];
  for (let i = 0; i < 3; i += 1) codes.push((await fetch(`${url}/page?path=/nope`)).status);
  await new Promise((resolve) => made.close(resolve));
  assert.deepEqual(codes, [200, 200, 429]);
});
