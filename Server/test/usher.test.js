// Gate staff: accounts made by the super admin, and what they can reach.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { app, request, bearer, cookie, answerReceipts, closeRedis } from "./helpers/appServer.js";
import { startAppDb } from "./helpers/appDb.js";

const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { Invitation } = await import("../models/invitation.model.js").then((m) => ({ Invitation: m.Invitation ?? m.InvitationModel ?? m.default }));
const { ScanLog } = await import("../models/scanLog.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserModel } = await import("../models/user.model.js");
const { Usher } = await import("../models/usher.model.js");
const { UsherSession } = await import("../models/usherSession.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { makeSeatToken } = await import("../service/ticketSeats.service.js");
const { isOriginAllowed } = await import("../utils/originAllowed.js");
const { redact } = await import("../utils/logger.js");
const { cleanUsername, makePassword, suggestUsername } = await import("../utils/usherCredentials.js");

const HOUR = 3600_000;
let db;
let admin;
let seq = 0;
before(async () => (db = await startAppDb()));
after(async () => {
  closeRedis();
  await db.stop();
});
beforeEach(async () => {
  await db.reset();
  const user = await UserModel.create({ email: "s@example.com", role: "super_admin", password: "x" });
  admin = cookie(user._id, "super_admin");
});

const base = "/api/auth/super_admin/ushers";
const makeEvent = async (extra = {}) => {
  const profile = await AdminProfile.create({
    userId: new mongoose.Types.ObjectId(), firstName: "O", lastName: "W", phone: "0911", email: `o${++seq}@example.com`, organizationName: "Org",
    paymentMethods: [{ provider: "Telebirr", accountNumber: "0911223344", receiverName: "Sample Organizer" }],
  });
  const event = await GenericEvent.create({
    adminId: profile._id, name: `Jazz ${seq}`, status: "published", links: { venues: { name: "Hall" } },
    dates: { start: { dateTime: new Date(Date.now() - HOUR) }, end: { dateTime: new Date(Date.now() + 3 * HOUR) } }, ...extra,
  });
  const tier = await TicketModel.create({ eventId: event._id, name: "Regular", price: 300, totalQuantity: 10, availableQuantity: 10 });
  return { event, tier, profile };
};
const order = (tier, extra = {}) =>
  UserTicketModel.create({
    userId: new mongoose.Types.ObjectId(), ticketId: tier._id, orderNo: `ORD-u${++seq}`, isVerified: true, quantity: 2, totalAmount: 600, status: "paid", ...extra,
  });
const make = async (events, extra = {}) => {
  const res = await request(app).post(base).set(admin).send({ name: "Abel Tesfaye", eventIds: events.map((e) => String(e.event._id)), ...extra });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
};
const signIn = (username, password) => request(app).post("/api/usher/login").send({ username, password });
const staff = async (events) => {
  const { usher, password } = await make(events);
  const res = await signIn(usher.username, password);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { id: usher.id, username: usher.username, password, token: res.body.token, body: res.body };
};
const scan = (token, eventId, code) => request(app).post(`/api/usher/events/${eventId}/scan`).set(bearer(token)).send({ token: code });
const sell = (token, eventId, ticketId) => request(app).post(`/api/usher/events/${eventId}/door-sale`).set(bearer(token)).send({ ticketId, receipt: "https://transactioninfo.ethiotelecom.et/receipt/DAB1234567" });

test("usernames and passwords are easy to read out and hard to guess", () => {
  const made = new Set(Array.from({ length: 200 }, makePassword));
  assert.equal(made.size, 200);
  for (const one of made) assert.match(one, /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/);
  assert.match(suggestUsername("Abel Tesfaye"), /^abel\d{3}$/);
  assert.match(suggestUsername("አቤል"), /^gate\d{3}$/);
  assert.equal(cleanUsername("  Abel482 "), "abel482");
  for (const bad of ["ab", "a b c", "<b>abc", { $ne: "" }, null, "x".repeat(31)]) assert.equal(cleanUsername(bad), "");
});

test("only a super admin makes accounts, and the password is shown once and kept as a hash", async () => {
  const one = await makeEvent();
  for (const role of ["user", "admin", "club_owner"]) {
    assert.equal((await request(app).get(base).set(cookie(new mongoose.Types.ObjectId(), role))).status, 403);
  }
  assert.equal((await request(app).get(base)).status, 401);

  const { usher, password } = await make([one]);
  assert.deepEqual(usher.events.map((e) => e.name), [one.event.name]);
  const stored = await Usher.findById(usher.id).select("+password").lean();
  assert.notEqual(stored.password, password);
  assert.match(stored.password, /^\$2/);
  const list = await request(app).get(base).set(admin);
  assert.equal(list.body.data.length, 1);
  assert.ok(!JSON.stringify(list.body).includes(password) && !JSON.stringify(list.body).includes("$2"));
  assert.ok(!JSON.stringify(await AuditLog.find().lean()).includes(password));
});

test("bad input and a taken username are refused", async () => {
  const send = (body) => request(app).post(base).set(admin).send(body);
  assert.equal((await send({ name: "A", eventIds: [] })).status, 400);
  assert.equal((await send({ name: "Abel", eventIds: ["nope"] })).status, 400);
  assert.equal((await send({ name: "Abel", eventIds: [{ $ne: null }] })).status, 400);
  assert.equal((await send({ name: "Abel", eventIds: [String(new mongoose.Types.ObjectId())] })).status, 400);
  assert.equal((await send({ name: "Abel", eventIds: [], username: "a b" })).status, 400);
  assert.equal((await send({ name: "Abel", eventIds: [], username: "Gate.One" })).status, 201);
  assert.equal((await send({ name: "Sara", eventIds: [], username: "gate.one" })).status, 409);
});

test("the events to choose from are the ones still open", async () => {
  const over = await makeEvent({ dates: { start: { dateTime: new Date(Date.now() - 60 * HOUR) }, end: { dateTime: new Date(Date.now() - 50 * HOUR) } } });
  await makeEvent({ status: "draft" });
  await makeEvent({ status: "cancelled" });
  const later = await makeEvent({ dates: { start: { dateTime: new Date(Date.now() + 9 * HOUR) }, end: { dateTime: new Date(Date.now() + 12 * HOUR) } } });
  const soon = await makeEvent();
  const res = await request(app).get(`${base}/events`).set(admin);
  assert.deepEqual(res.body.data.map((e) => e.id), [String(soon.event._id), String(later.event._id)]);
  assert.equal(res.body.data[0].organizer, "Org");
  const { usher } = await make([over, soon]);
  assert.deepEqual(usher.events.map((e) => e.over), [true, false]);
});

test("signing in shows only the events that were given", async () => {
  const [one, two, draft] = [await makeEvent(), await makeEvent(), await makeEvent({ status: "draft" })];
  const { usher, password } = await make([one, draft]);
  const ok = await signIn(` ${usher.username.toUpperCase()} `, password);
  assert.match(ok.body.token, /^ush_[\w-]{43}$/);
  assert.deepEqual(ok.body.events.map((e) => e.id), [String(one.event._id)]);
  assert.equal(ok.body.events[0].tiers[0].price, 300);
  assert.equal(ok.headers["set-cookie"], undefined);

  const wrong = await Promise.all([signIn(usher.username, "nope"), signIn("nobody99", password), signIn({ $ne: "" }, password), signIn(usher.username, { $ne: "" })]);
  for (const res of wrong) {
    assert.equal(res.status, 401);
    assert.equal(res.body.message, "Wrong username or password");
  }
  assert.ok(!JSON.stringify(ok.body).includes(String(two.event._id)));
});

test("the token opens nothing but the gate routes, and other sign-ins do not open those", async () => {
  const one = await makeEvent();
  const { token } = await staff([one]);
  const closed = [["get", "/api/auth/admin/events"], ["get", base], ["get", "/api/app/me"], ["get", "/api/auth/tickets_home"], ["patch", "/api/auth/tickets/qr"], ["post", "/api/auth/super_admin/scan"], ["get", "/api/auth/admin/door-sale/options"]];
  for (const [method, path] of closed) assert.equal((await request(app)[method](path).set(bearer(token))).status, 401, path);
  assert.equal((await request(app).get("/api/usher/me").set(admin)).status, 401);
  assert.equal((await request(app).get("/api/usher/me")).status, 401);
  assert.equal((await request(app).get("/api/usher/me").set(bearer(`ush_${"a".repeat(43)}`))).status, 401);
});

test("a ticket is let in once, with who scanned it, and without the buyer's email", async () => {
  const one = await makeEvent();
  const { token, username } = await staff([one]);
  const buyer = await UserModel.create({ email: "buyer@example.com", password: "x" });
  const bought = await order(one.tier, { userId: buyer._id });
  const first = await scan(token, one.event._id, bought.orderNo);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.outcome, "checked_in");
  assert.equal(first.body.ticket.quantity, 2);
  assert.ok(!JSON.stringify(first.body).includes("buyer@example.com"));
  assert.equal((await scan(token, one.event._id, bought.orderNo)).body.outcome, "already_scanned");
  assert.equal((await ScanLog.find({ scannerEmail: username })).length, 2);
  assert.equal((await AuditLog.find({ action: "ticket.scan", actorEmail: username, actorRole: "usher" })).length, 2);

  const seats = await order(one.tier);
  const seat = await scan(token, one.event._id, makeSeatToken(seats.orderNo, 1));
  assert.equal(seat.body.ticket.quantity, 1);
  const progress = await request(app).get(`/api/usher/events/${one.event._id}/progress`).set(bearer(token));
  assert.equal(progress.body.sold, 4);
  assert.equal(progress.body.inside, 3);
  assert.equal(progress.body.scans.length, 3);
  assert.ok(!JSON.stringify(progress.body).includes("buyer@example.com"));
});

test("tickets of another event are refused and stay unused", async () => {
  const [one, two] = [await makeEvent(), await makeEvent()];
  const { token } = await staff([one]);
  const other = await order(two.tier);
  assert.equal((await scan(token, one.event._id, other.orderNo)).status, 403);
  assert.equal((await scan(token, two.event._id, other.orderNo)).status, 403);
  assert.equal((await scan(token, "nope", other.orderNo)).status, 403);
  assert.equal((await request(app).get(`/api/usher/events/${two.event._id}/progress`).set(bearer(token))).status, 403);
  // Its ticket type is gone, so nobody can tell which event it was for.
  const lost = await order({ _id: new mongoose.Types.ObjectId() });
  assert.equal((await scan(token, one.event._id, lost.orderNo)).status, 403);
  for (const row of await UserTicketModel.find().lean()) assert.notEqual(row.checked?.checkedIn, true);
  assert.equal((await scan(token, one.event._id, { $ne: "" })).status, 400);
  assert.equal((await scan(token, one.event._id, "ORD-missing")).status, 404);
  assert.equal((await scan(token, one.event._id, (await order(one.tier, { status: "pending", isVerified: false })).orderNo)).status, 403);
});

test("an invitation works at its own event only", async () => {
  const [one, two] = [await makeEvent(), await makeEvent()];
  const { token } = await staff([one, two]);
  const pass = await Invitation.create({ eventId: one.event._id, adminId: one.profile._id, guestName: "Sara", orderId: new mongoose.Types.ObjectId() });
  assert.equal((await scan(token, two.event._id, pass.ticketId)).status, 403);
  const ok = await scan(token, one.event._id, pass.ticketId);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.holder, "Sara");
  assert.equal(ok.body.type, "invitation");
});

test("a cancelled or finished event is shown as closed and lets nobody in", async () => {
  const over = await makeEvent({ dates: { start: { dateTime: new Date(Date.now() - 60 * HOUR) }, end: { dateTime: new Date(Date.now() - 50 * HOUR) } } });
  const cancelled = await makeEvent({ status: "cancelled" });
  const open = await makeEvent();
  const { token, body } = await staff([over, cancelled, open]);
  assert.equal(body.events[0].id, String(open.event._id));
  for (const one of [over, cancelled]) {
    const shown = body.events.find((e) => e.id === String(one.event._id));
    assert.ok(shown.closed);
    assert.deepEqual(shown.tiers, []);
    assert.equal((await scan(token, one.event._id, (await order(one.tier)).orderNo)).status, 409);
    assert.ok((await sell(token, one.event._id, one.tier._id)).status >= 400);
  }
});

test("a door sale is made for the given event only, under the organizer, with who sold it", async () => {
  const [one, two] = [await makeEvent(), await makeEvent()];
  const { token, id, username } = await staff([one]);
  answerReceipts(600, "DAB1234567");
  assert.equal((await sell(token, one.event._id, two.tier._id)).status, 403);
  assert.equal((await sell(token, two.event._id, two.tier._id)).status, 403);
  const sold = await sell(token, one.event._id, one.tier._id);
  assert.equal(sold.status, 201, JSON.stringify(sold.body));
  assert.equal(sold.body.sale.quantity, 2);
  const saved = await UserTicketModel.findOne({ channel: "door" }).lean();
  assert.equal(String(saved.soldBy), id);
  assert.equal(String(saved.userId), String(one.profile.userId));
  assert.equal((await AuditLog.countDocuments({ action: "order.door_sale", actorEmail: username })), 1);
  assert.equal((await sell(token, one.event._id, one.tier._id)).status, 400);
  assert.equal((await request(app).get(base).set(admin)).body.data[0].sold, 2);
});

test("taking an event away, a new password, turning off and deleting all count at once", async () => {
  const [one, two] = [await makeEvent(), await makeEvent()];
  const who = await staff([one]);
  const change = (body) => request(app).patch(`${base}/${who.id}`).set(admin).send(body);
  const mine = (token) => request(app).get("/api/usher/me").set(bearer(token));

  await change({ eventIds: [String(two.event._id)] });
  assert.deepEqual((await mine(who.token)).body.events.map((e) => e.id), [String(two.event._id)]);
  assert.equal((await scan(who.token, one.event._id, (await order(one.tier)).orderNo)).status, 403);

  const reset = await request(app).post(`${base}/${who.id}/password`).set(admin);
  assert.equal((await mine(who.token)).status, 401);
  assert.equal((await signIn(who.username, who.password)).status, 401);
  const again = await signIn(who.username, reset.body.data.password);
  assert.equal(again.status, 200);

  await change({ active: false });
  assert.equal((await mine(again.body.token)).status, 401);
  assert.equal((await signIn(who.username, reset.body.data.password)).status, 403);
  await change({ active: true });
  assert.equal((await mine(again.body.token)).status, 401);

  const last = await signIn(who.username, reset.body.data.password);
  assert.equal((await request(app).delete(`${base}/${who.id}`).set(admin)).status, 200);
  assert.equal((await mine(last.body.token)).status, 401);
  assert.equal((await change({ active: true })).status, 404);
  assert.equal(await UsherSession.countDocuments(), 0);
});

test("a sign-in that was under way during a reset or a turn-off does not survive it", async () => {
  const who = await staff([]);
  const late = await UsherSession.findOne({ usherId: who.id }).lean();
  const works = async () => (await request(app).get("/api/usher/me").set(bearer(who.token))).status;
  assert.equal(await works(), 200);
  await request(app).post(`${base}/${who.id}/password`).set(admin);
  await UsherSession.create(late); // saved just after the reset cleared the others
  assert.equal(await works(), 401);

  await UsherSession.updateMany({}, { $set: { version: 1 } });
  assert.equal(await works(), 200);
  await request(app).patch(`${base}/${who.id}`).set(admin).send({ active: false });
  await request(app).patch(`${base}/${who.id}`).set(admin).send({ active: true });
  await UsherSession.create({ ...late, version: 1 });
  assert.equal(await works(), 401);
});

test("signing in again and again is stopped too", async () => {
  const { usher, password } = await make([], { username: "again-and-again" });
  const answers = [];
  for (let i = 0; i < 41; i += 1) answers.push((await signIn(usher.username, password)).status);
  assert.equal(answers.at(39), 200);
  assert.equal(answers.at(40), 429);
});

test("signing out ends that phone, and an old token stops working", async () => {
  const who = await staff([]);
  const second = (await signIn(who.username, who.password)).body.token;
  await request(app).post("/api/usher/logout").set(bearer(who.token));
  assert.equal((await request(app).get("/api/usher/me").set(bearer(who.token))).status, 401);
  assert.equal((await request(app).get("/api/usher/me").set(bearer(second))).status, 200);
  await UsherSession.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await request(app).get("/api/usher/me").set(bearer(second))).status, 401);
});

test("wrong tries on one account are stopped without stopping the others", async () => {
  await db.reset({ loginAttempts: 5 });
  const user = await UserModel.create({ email: "s2@example.com", role: "super_admin", password: "x" });
  admin = cookie(user._id, "super_admin");
  const [a, b] = [await make([], { username: "limit-a" }), await make([], { username: "limit-b" })];
  for (let i = 0; i < 5; i += 1) assert.equal((await signIn("limit-a", "wrong")).status, 401);
  assert.equal((await signIn("limit-a", a.password)).status, 429);
  assert.equal((await signIn("limit-b", b.password)).status, 200);
});

test("the gate site may call the server, and its tokens stay out of the log", () => {
  assert.equal(isOriginAllowed("https://usher.paysso.et", "", true), true);
  assert.equal(isOriginAllowed("https://usher.paysso.et.evil.com", "", true), false);
  assert.ok(!redact(`x ush_${"a".repeat(43)}`).includes("aaaa"));
});
