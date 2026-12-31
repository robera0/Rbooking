import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET = "test-secret";
const { default: actingRouter } = await import("../routes/actingOrganizer.routes.js");
const { UserModel } = await import("../models/user.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { default: redisClient } = await import("../config/redis.js");

let mongo;
let server;
let base;
let profile;
let superAdmin;
let organizer;
before(async () => {
  mongo = await startTestMongo();
  superAdmin = await UserModel.create({ email: "boss@x.test", password: "x", role: "super_admin" });
  organizer = await UserModel.create({ email: "org@x.test", password: "x", role: "admin" });
  profile = await AdminProfile.create({ userId: organizer._id, firstName: "A", lastName: "B", phone: "0900000000", email: "org@x.test", organizationName: "Org" });
  const app = express();
  app.use(express.json(), cookieParser());
  app.use("/sa", actingRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/sa/organizers`;
});
after(async () => {
  server.close();
  redisClient.disconnect?.();
  await mongo.stop();
});

const call = (user, path, init = {}) =>
  fetch(`${base}/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Cookie: `accessToken=${jwt.sign({ id: String(user._id), email: user.email, role: user.role }, "test-secret")}`,
    },
  });

test("only the super admin can act for an organizer", async () => {
  assert.equal((await call(organizer, `${profile._id}/act/referrals`)).status, 403);
  assert.equal((await call(superAdmin, "000000000000000000000000/act/referrals")).status, 404);
});

test("the super admin creates a referral code for the organizer, and it is audited", async () => {
  const created = await call(superAdmin, `${profile._id}/act/referrals`, {
    method: "POST", body: JSON.stringify({ name: "Promoter", code: "PROMO1" }),
  });
  assert.equal(created.status, 201);
  const list = await (await call(superAdmin, `${profile._id}/act/referrals`)).json();
  assert.equal(list.referrals.length, 1);
  // Written in the background after the answer, so wait for it, not for a fixed time.
  let rows = [];
  for (let i = 0; i < 100 && !rows.length; i++) {
    rows = await AuditLog.find().lean();
    if (!rows.length) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actorEmail, "boss@x.test");
  assert.match(rows[0].message, /Org/);
});

test("the organizer's event, draft or not, can be loaded for editing with its tickets", async () => {
  const { Event } = await import("../models/events.model.js");
  const { TicketModel } = await import("../models/ticket.model.js");
  const event = await Event.create({ type: "generic", name: "Draft", status: "draft", adminId: profile._id, links: { venues: { name: "Hall" } } });
  await TicketModel.create({ eventId: event._id, name: "Regular", price: 10, totalQuantity: 5, availableQuantity: 5 });
  const response = await call(superAdmin, `${profile._id}/act/events/${event._id}/editable`);
  const body = await response.json();
  assert.equal(response.status, 200, body.message);
  assert.equal(body.tickets.length, 1);
});
