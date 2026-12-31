// Signing in to the phone app, its tokens, and what they may reach.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { app, request, routers, bearer, cookie, login, register, registerOrganizer, closeRedis, PASSWORD } from "./helpers/appServer.js";
import { startAppDb } from "./helpers/appDb.js";
import { initDataFor } from "./helpers/telegramFixtures.js";

const { AppSession } = await import("../models/appSession.model.js");
const { UserModel } = await import("../models/user.model.js");
const { ProfileModel } = await import("../models/profile.model.js");
const { resetPasswordWithToken } = await import("../service/passwordReset.service.js");
const { updateUser, updateOrganizerStatus, deleteUser } = await import("../service/superAdminActions.service.js");
const { signOutEverywhere } = await import("../service/support.service.js");
const { suspendUsers } = await import("../controllers/admin.controller.js");
const { startAppSession } = await import("../service/appSession.service.js");
const { isOriginAllowed } = await import("../utils/originAllowed.js");

let db;
before(async () => (db = await startAppDb()));
after(async () => {
  closeRedis();
  await db.stop();
});
beforeEach(async () => db.reset());

const ID = "a".repeat(24);
const CLOSED = "This is not available in the app. Please use paysso.et.";
const account = async (email, role = "user", extra = {}) =>
  UserModel.create({ email, role, password: await bcrypt.hash(PASSWORD, 4), ...extra });
const me = (token) => request(app).get("/api/app/me").set(bearer(token));
const superReq = () => ({ user: { id: String(new mongoose.Types.ObjectId()), role: "super_admin" }, headers: {}, ip: "::1" });

test("each slot signs in its own role and refuses the others", async () => {
  await account("b@example.com");
  await account("o@example.com", "admin");
  await account("s@example.com", "super_admin");
  await account("c@example.com", "club_owner");

  const buyer = await login("B@Example.com ");
  assert.equal(buyer.status, 200);
  assert.match(buyer.body.token, /^app_[\w-]{43}$/);
  assert.equal(buyer.body.me.slot, "buyer");
  assert.equal(buyer.body.paymentMode, "in_app");
  assert.equal(buyer.body.siteUrl, "https://paysso.test");
  assert.equal(buyer.headers["set-cookie"], undefined);
  assert.equal((await login("o@example.com", "organizer")).status, 200);

  for (const [email, slot] of [["b@example.com", "organizer"], ["o@example.com", "buyer"], ["s@example.com", "buyer"], ["s@example.com", "organizer"], ["c@example.com", "organizer"]]) {
    const refused = await login(email, slot);
    assert.equal(refused.status, 403, `${email} ${slot}`);
    assert.equal(refused.body.token, undefined);
  }
  assert.equal((await login("b@example.com", "admin")).status, 400);
});

test("a wrong password and an unknown email answer alike; suspended is refused", async () => {
  await account("b@example.com");
  await account("g@example.com", "user", { password: undefined, googleId: "g1" });
  await account("x@example.com", "user", { status: "suspended" });
  const answers = await Promise.all([login("b@example.com", "buyer", "nope-nope"), login("none@example.com"), login("g@example.com")]);
  for (const answer of answers) {
    assert.equal(answer.status, 401);
    assert.equal(answer.body.message, "Wrong email or password");
  }
  assert.equal((await login("x@example.com")).status, 403);
});

test("operators and wrong types in a body never reach a query", async () => {
  await account("b@example.com");
  for (const body of [
    { email: { $ne: null }, password: PASSWORD, slot: "buyer" },
    { email: "b@example.com", password: { $ne: null }, slot: "buyer" },
    { email: ["b@example.com"], password: PASSWORD, slot: "buyer" },
    { email: "b@example.com", password: PASSWORD, slot: { $ne: null } },
    {},
  ]) {
    assert.equal((await request(app).post("/api/app/login").send(body)).status, 400, JSON.stringify(body));
  }
  for (const extra of [{ email: { $gt: "" } }, { fullname: { a: 1 } }, { password: 12345678 }, { password: "short" }, { email: "no" }]) {
    assert.equal((await register("new@example.com", extra)).status, 400, JSON.stringify(extra));
    assert.equal((await registerOrganizer("new@example.com", extra.fullname ? { firstName: extra.fullname } : extra)).status, 400);
  }
  assert.equal(await UserModel.countDocuments(), 1);
});

test("registering makes a buyer and signs them in; a taken email is refused", async () => {
  const made = await register("New@example.com");
  assert.equal(made.status, 201);
  assert.deepEqual(made.body.me, { name: "Abel Tesfaye", phone: "", email: "new@example.com", language: "en", notifySales: false, slot: "buyer" });
  assert.equal((await ProfileModel.findOne().lean()).fullName, "Abel Tesfaye");
  assert.equal((await register("new@example.com")).status, 400);
});

test("only a hash of the token is stored", async () => {
  const { body } = await register();
  const stored = await AppSession.findOne().lean();
  assert.equal(stored.tokenHash, crypto.createHash("sha256").update(body.token).digest("hex"));
  assert.ok(!JSON.stringify(stored).includes(body.token));
});

test("a token ends after 90 days unused, and use extends it at most once a day", async () => {
  const { body } = await register();
  const day = 86_400_000;
  const first = await AppSession.findOne().lean();
  await me(body.token);
  assert.equal((await AppSession.findOne().lean()).expiresAt.getTime(), first.expiresAt.getTime());

  await AppSession.updateOne({}, { lastUsedAt: new Date(Date.now() - 2 * day), expiresAt: new Date(Date.now() + day) });
  assert.equal((await me(body.token)).status, 200);
  assert.ok((await AppSession.findOne().lean()).expiresAt.getTime() > Date.now() + 89 * day);

  await AppSession.updateOne({}, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await me(body.token)).status, 401);
});

test("ten sessions per account and slot; the oldest goes", async () => {
  const first = (await register()).body.token;
  const tokens = [];
  for (let i = 0; i < 10; i++) tokens.push((await login("buyer@example.com")).body.token);
  assert.equal(await AppSession.countDocuments(), 10);
  assert.equal((await me(first)).status, 401);
  assert.equal((await me(tokens[0])).status, 200);
});

test("logout ends that session only", async () => {
  const one = (await register()).body.token;
  const two = (await login("buyer@example.com")).body.token;
  assert.equal((await request(app).post("/api/app/logout").set(bearer(one))).status, 200);
  assert.equal((await me(one)).status, 401);
  assert.equal((await me(two)).status, 200);
});

test("a suspended account or a changed role is refused at once", async () => {
  const { body } = await register();
  await UserModel.updateOne({}, { status: "suspended" });
  assert.equal((await me(body.token)).status, 403);
  await UserModel.updateOne({}, { status: "active", role: "super_admin" });
  assert.equal((await me(body.token)).status, 401);
});

test("password reset, password change, suspension and sign out everywhere end sessions", async () => {
  const fresh = async () => {
    await db.reset();
    const { body } = await register();
    const user = await UserModel.findOne();
    return { token: body.token, user };
  };
  const gone = async (what) => assert.equal(await AppSession.countDocuments(), 0, what);

  let { user } = await fresh();
  const reset = "f".repeat(64);
  await UserModel.updateOne({ _id: user._id }, { resetToken: crypto.createHash("sha256").update(reset).digest("hex"), resetTokenExpires: new Date(Date.now() + 60_000) });
  await resetPasswordWithToken(reset, "Another-pass-2");
  await gone("reset");

  ({ user } = await fresh());
  const changed = await request(app).put("/api/auth/user").set(cookie(user._id, "user")).send({ password: "Another-pass-2", currentPass: PASSWORD });
  assert.equal(changed.status, 200);
  await gone("change");

  ({ user } = await fresh());
  await updateUser(superReq(), String(user._id), { status: "banned" });
  await gone("banned");

  ({ user } = await fresh());
  await deleteUser(superReq(), String(user._id));
  await gone("deleted by super admin");

  ({ user } = await fresh());
  await signOutEverywhere(superReq(), String(user._id));
  await gone("support");

  ({ user } = await fresh());
  const res = { status() { return this; }, json() {} };
  await new Promise((resolve) => {
    res.json = resolve;
    suspendUsers({ ...superReq(), body: { userIds: [String(user._id)] } }, res, resolve);
  });
  await gone("admin suspend");

  await db.reset();
  await registerOrganizer();
  const { AdminProfile } = await import("../models/adminProfile.model.js");
  await updateOrganizerStatus(superReq(), String((await AdminProfile.findOne().lean())._id), { status: "suspended" });
  await gone("organizer suspended");
});

const call = (token, method, path) => request(app)[method.toLowerCase()](path).set(bearer(token)).send({});

test("every listed route is reachable by its slot", async () => {
  const buyer = (await register()).body.token;
  const organizer = (await registerOrganizer()).body.token;
  const shared = [["GET", "/api/app/me"], ["PATCH", "/api/app/me"], ["DELETE", "/api/app/me"]];
  const lists = [
    [buyer, [...shared,
      ["POST", `/api/auth/ticket/${ID}/purchase`], ["POST", `/api/auth/ticket/${ID}/verify`], ["GET", "/api/auth/tickets_home"],
      ["GET", `/api/auth/tickets_home/${ID}`], ["GET", `/api/auth/tickets_home/${ID}/seats`], ["GET", "/api/auth/wishlist"],
      ["POST", "/api/auth/wishlist/add"], ["POST", "/api/auth/wishlist/remove"], ["POST", "/api/app/logout"]]],
    [organizer, [...shared,
      ["PATCH", "/api/auth/tickets/qr"], ["GET", "/api/auth/admin/events"], ["GET", "/api/auth/admin/analytics/sales"],
      ["GET", "/api/auth/admin/analytics/transactions"], ["POST", `/api/app/organizer/events/${ID}/share`], ["GET", "/api/app/organizer"],
      ["PATCH", "/api/app/organizer"], ["PUT", "/api/app/organizer/payment"], ["POST", "/api/auth/admin/addEvents"],
      ["PATCH", `/api/auth/admin/events/${ID}`], ["POST", "/api/app/logout"]]],
  ];
  for (const [token, routes] of lists) {
    for (const [method, path] of routes) {
      const answer = await call(token, method, path);
      assert.notEqual(answer.status, 401, `${method} ${path}`);
      assert.notEqual(answer.body.message, CLOSED, `${method} ${path}`);
    }
  }
});

const routesOf = (router) =>
  router.stack.filter((l) => l.route).flatMap((l) =>
    Object.keys(l.route.methods).filter((m) => m !== "_all").map((m) => [m.toUpperCase(), l.route.path.replace(/:\w+/g, ID)]));

test("super admin, settings, users and website-only routes are closed to both slots", async () => {
  const tokens = [(await register()).body.token, (await registerOrganizer()).body.token];
  const all = (prefix, router) => routesOf(router).map(([m, p]) => [m, `${prefix}${p}`]);
  const routes = [
    ...all("/api/auth/super_admin", routers.superAdmin),
    ...["/events", "/users", "/orders", `/events/${ID}/editable`, "/settings", "/door-sale"].map((p) => ["GET", `/api/auth/super_admin/organizers/${ID}/act${p}`]),
    ["POST", `/api/auth/super_admin/organizers/${ID}/act/addEvents`],
    ...all("/api/auth/admin", routers.addon),
    ...all("/api/auth/admin", routers.adminSettings),
    ...all("/api/auth", routers.profile),
    ...all("/api/auth", routers.notification),
    ["GET", "/api/auth/admin/users"], ["POST", "/api/auth/admin/users"], ["POST", "/api/auth/admin/users/suspend"],
    ["DELETE", "/api/auth/admin/events/delete"], ["PATCH", `/api/auth/ticket/${ID}/status`], ["GET", "/api/auth/user"],
    ["PUT", "/api/auth/user"], ["PUT", `/api/admin/events/${ID}`], ["POST", `/api/events/${ID}/follow`],
    ["GET", "/api/club-reservations"], ["GET", "/api/club-owner/club"], ["POST", `/api/auth/events/${ID}/comments`],
    ["PATCH", `/api/comments/${ID}/like`],
    ["GET", "/api/telegram/me"], ["GET", "/api/telegram/organizer"], ["POST", "/api/telegram/connect"], ["POST", "/api/telegram/organizer"],
  ];
  assert.ok(routes.length > 60);
  for (const token of tokens) {
    for (const [method, path] of routes) {
      const answer = await call(token, method, path);
      assert.equal(answer.status, 403, `${method} ${path} ${answer.status}`);
    }
  }
  // Each slot is closed to the other's routes.
  assert.equal((await call(tokens[0], "GET", "/api/auth/admin/events")).status, 403);
  assert.equal((await call(tokens[1], "GET", "/api/auth/tickets_home")).status, 403);
});

test("an app token is no cookie or Telegram token, nor the reverse", async () => {
  const { body } = await register();
  const user = await UserModel.findOne().lean();
  const asCookie = await request(app).get("/api/auth/tickets_home").set("Cookie", `accessToken=${body.token}`);
  assert.ok([401, 403].includes(asCookie.status));

  const telegram = (await request(app).post("/api/telegram/session").send({ initData: initDataFor(9) })).body.token;
  assert.equal((await me(telegram)).status, 401);
  assert.equal((await me(`app_${telegram}`)).status, 401);
  assert.equal((await request(app).get("/api/app/me").set(cookie(user._id, "user"))).status, 401);
  assert.equal((await request(app).get("/api/telegram/me").set(bearer(body.token))).status, 403);

  // A bad bearer never falls back to a good cookie.
  for (const bad of [`app_${"x".repeat(43)}`, "nonsense", ""]) {
    const answer = await request(app).get("/api/auth/tickets_home").set({ ...cookie(user._id, "user"), Authorization: `Bearer ${bad}` });
    assert.equal(answer.status, 401, bad);
  }
});

test("only the app's two origins are added, in production too", async () => {
  for (const origin of ["https://app.paysso.et", "capacitor://app.paysso.et"]) assert.ok(isOriginAllowed(origin, "", true));
  for (const origin of ["http://app.paysso.et", "https://app.paysso.et.evil.com", "capacitor://localhost", "https://localhost", "http://localhost:5173", "null"]) {
    assert.equal(isOriginAllowed(origin, "", true), false, origin);
  }
  const preflight = await request(app).options("/api/app/me").set("Origin", "capacitor://app.paysso.et").set("Access-Control-Request-Method", "PATCH");
  assert.equal(preflight.headers["access-control-allow-origin"], "capacitor://app.paysso.et");
});

test("sign-in, sign-up and delete are limited, and sign-in shares the website's count", async () => {
  await db.reset({ loginAttempts: 5 });
  const { loginLimiter } = await import("../middlewares/loginLimiter.js");
  await loginLimiter.resetKey("::ffff:127.0.0.1");
  await loginLimiter.resetKey("127.0.0.1");
  const statuses = async (times, send) => {
    const seen = [];
    for (let i = 0; i < times; i++) seen.push((await send(i)).status);
    return seen;
  };
  assert.ok((await statuses(8, () => login("none@example.com"))).includes(429));
  assert.ok((await statuses(8, (i) => register(`r${i}@example.com`))).includes(429));
  const owner = await account("d@example.com");
  const session = await startAppSession(owner._id, "buyer");
  const deletes = await statuses(8, () => request(app).delete("/api/app/me").set(bearer(session)).send({ password: "wrong-wrong" }));
  assert.ok(deletes.includes(429), deletes.join());
});
