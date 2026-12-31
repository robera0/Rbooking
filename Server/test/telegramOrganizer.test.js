import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { startTestMongo } from "./helpers/testMongo.js";
import { seedEvent } from "./helpers/telegramFixtures.js";
import {
  app, request, bearer, webCookie, signIn, makeOrganizer, newOrganizer, savePayment, addDraft, patchEvent, tier,
  TELEBIRR,
} from "./helpers/organizerApp.js";

const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { TelegramMessage } = await import("../models/telegramMessage.model.js");
const { UserModel } = await import("../models/user.model.js");
const { ProfileModel } = await import("../models/profile.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { AuditLog } = await import("../models/auditLog.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { orderPaid } = await import("../service/telegramNotify.service.js");
const { moveOrders, finishRetiring } = await import("../service/telegramAccount.service.js");
const { forgetAccount } = await import("../utils/accountState.js");
const { telegramMayCall } = await import("../utils/telegramScope.js");

const MODELS = [TelegramAccount, TelegramMessage, UserModel, ProfileModel, AdminProfile, AuditLog, UserTicketModel];
let mongo;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all(MODELS.map((m) => m.init()));
});
after(async () => mongo.stop());
beforeEach(async () => {
  await Promise.all(MODELS.map((m) => m.deleteMany({})));
});

const organizers = () => UserModel.find({ role: "admin" }).lean();
const accountOf = (id) => TelegramAccount.findOne({ telegramId: String(id) }).lean();
const PASSWORD = "Test-only-pass-1";
const webOrganizer = async (email = "web@example.com") => {
  const user = await UserModel.create({ email, role: "admin", password: await bcrypt.hash(PASSWORD, 4) });
  await AdminProfile.create({
    userId: user._id, firstName: "Web", lastName: "Org", phone: "0911000000", email, organizationName: "Web Events",
    paymentMethods: [TELEBIRR],
  });
  return user;
};
const connect = (token, email) =>
  request(app).post("/api/telegram/connect").set(bearer(token)).send({ slot: "organizer", email, password: PASSWORD });
const disconnect = (token) => request(app).delete("/api/telegram/connect/organizer").set(bearer(token));
const getOrganizer = (token) => request(app).get("/api/telegram/organizer").set(bearer(token));
const patchOrganizer = (token, body) => request(app).patch("/api/telegram/organizer").set(bearer(token)).send(body);

test("an organizer account is made without signing up, apart from the buyer", async () => {
  const buyer = await signIn(1);
  const answer = await makeOrganizer(buyer.token);
  assert.equal(answer.status, 200);
  assert.ok(answer.body.organizerToken);
  assert.equal(answer.body.me.connected.organizer, true);
  assert.equal(answer.body.me.madeInTelegram, true);

  const account = await accountOf(1);
  assert.equal(String(account.organizerUserId), String(account.ownOrganizerId));
  assert.notEqual(String(account.userId), String(account.ownOrganizerId));
  const user = await UserModel.findById(account.ownOrganizerId).lean();
  assert.equal(user.email, "tg-org-1@telegram.invalid");
  assert.ok(!user.password.startsWith("$2"));
  const profile = await AdminProfile.findOne({ userId: user._id }).lean();
  assert.equal(profile.organizationName, "Sunrise Events");
  assert.equal(profile.phone, "+251911234567");
  assert.equal(profile.isVerified, false);
});

test("simultaneous and repeated calls give one organizer", async () => {
  const { token } = await signIn(2);
  const answers = await Promise.all([1, 2, 3, 4].map(() => makeOrganizer(token)));
  assert.deepEqual(answers.map((a) => a.status), [200, 200, 200, 200]);
  await makeOrganizer(token, { organizationName: "Another name", phone: "0922000000" });
  assert.equal((await organizers()).length, 1);
  assert.equal(await AdminProfile.countDocuments({}), 1);
  assert.equal((await AdminProfile.findOne({}).lean()).organizationName, "Sunrise Events");
});

test("a run that stopped after making the user is completed by the next", async () => {
  const { token } = await signIn(3);
  await makeOrganizer(token);
  await AdminProfile.deleteMany({});
  await TelegramAccount.updateOne({ telegramId: "3" }, { $unset: { organizerUserId: "" } });
  assert.equal((await makeOrganizer(token)).status, 200);
  assert.equal((await organizers()).length, 1);
  assert.equal(await AdminProfile.countDocuments({}), 1);
});

test("someone who signed up with the placeholder address is never adopted", async () => {
  const squatter = await UserModel.create({ email: "tg-org-4@telegram.invalid", role: "admin", password: "x" });
  const { token } = await signIn(4);
  assert.equal((await makeOrganizer(token)).status, 200);
  const account = await accountOf(4);
  assert.notEqual(String(account.ownOrganizerId), String(squatter._id));
});

test("bad input is refused and creates nothing", async () => {
  const { token } = await signIn(5);
  for (const body of [
    {}, { organizationName: "A", phone: "0911234567" }, { organizationName: "x".repeat(81), phone: "0911234567" },
    { organizationName: { $ne: "" }, phone: "0911234567" }, { organizationName: "Fine", phone: "12345" },
    { organizationName: "Fine", phone: ["0911234567"] },
  ]) {
    assert.equal((await makeOrganizer(token, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await organizers()).length, 0);
});

test("a suspended organizer is neither remade nor bypassed", async () => {
  const { buyer } = await newOrganizer(6);
  const account = await accountOf(6);
  await UserModel.updateOne({ _id: account.ownOrganizerId }, { status: "suspended" });
  forgetAccount(account.ownOrganizerId);
  assert.equal((await makeOrganizer(buyer)).status, 403);
  assert.equal((await organizers()).length, 1);
});

test("each slot reaches only its own routes", async () => {
  const { buyer, organizer } = await newOrganizer(7);
  assert.equal((await makeOrganizer(organizer)).status, 403);
  assert.equal((await getOrganizer(buyer)).status, 403);
  assert.equal((await patchOrganizer(buyer, { phone: "0911000000" })).status, 403);
  assert.equal((await savePayment(buyer)).status, 403);
  assert.equal((await addDraft(bearer(buyer))).status, 403);
  assert.equal((await patchEvent(bearer(buyer), "a".repeat(24), { name: "x" })).status, 403);

  const ID = "b".repeat(24);
  for (const [method, path] of [
    ["DELETE", "/api/auth/admin/events/delete"], ["DELETE", `/api/auth/admin/events/${ID}`],
    ["PUT", "/api/auth/admin/settings"], ["GET", "/api/auth/admin/users"], ["PUT", `/api/admin/events/${ID}`],
    ["POST", `/api/auth/admin/events/${ID}/tickets`], ["PATCH", "/api/auth/admin/events/delete"],
    ["DELETE", "/api/telegram/organizer"], ["PUT", "/api/telegram/organizer"],
  ]) {
    assert.equal(telegramMayCall("organizer", method, path), false, `${method} ${path}`);
    assert.equal(telegramMayCall("buyer", method, path), false, `${method} ${path}`);
  }
});

test("name, phone and payment accounts of an account made here", async () => {
  const { organizer } = await newOrganizer(8);
  assert.equal((await patchOrganizer(organizer, { organizationName: "New Name" })).body.organizer.organizationName, "New Name");
  assert.equal((await patchOrganizer(organizer, { isVerified: true })).status, 400);
  assert.equal((await patchOrganizer(organizer, {})).status, 400);

  const saved = await savePayment(organizer, [{ ...TELEBIRR, receiverName: "Abel Tesfaye", extra: "no" }]);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.organizer.payable, true);
  assert.equal(saved.body.organizer.paymentMethods[0].receiverName, "Abel");
  assert.equal(await AuditLog.countDocuments({ action: "payment.accounts" }), 1);
  for (const bad of [
    [{ ...TELEBIRR, provider: "Other" }], [{ ...TELEBIRR, accountNumber: "abc" }],
    [{ ...TELEBIRR, receiverName: "" }], [{ ...TELEBIRR, accountNumber: { $gt: "" } }],
    [{ provider: "CBE", accountNumber: "123", receiverName: "Abel" }], "nope",
  ]) {
    assert.equal((await savePayment(organizer, bad)).status, 400, JSON.stringify(bad));
  }
});

test("the last account cannot be switched off while paid tickets are on sale", async () => {
  const { organizer } = await newOrganizer(9);
  await savePayment(organizer);
  await AdminProfile.updateMany({}, { isVerified: true });
  const { body } = await addDraft(bearer(organizer));
  const published = await patchEvent(bearer(organizer), body.event._id, { status: "published", priceRanges: [tier(100)] });
  assert.equal(published.status, 200);
  const off = await savePayment(organizer, [{ ...TELEBIRR, isActive: false }]);
  assert.equal(off.status, 400);
  assert.match(off.body.message, /paid tickets on sale/);
});

test("the website settings page saves accounts as before", async () => {
  const user = await webOrganizer();
  const put = (paymentMethods) =>
    request(app).put("/api/auth/admin/settings").set(webCookie(user._id)).send({ paymentMethods });
  const ok = await put([{ provider: "Telebirr", accountNumber: "anything", receiverName: "Sara Bekele" }]);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.message, "Settings updated successfully");
  assert.equal((await AdminProfile.findOne({ userId: user._id }).lean()).paymentMethods[0].receiverName, "Sara");
  const bad = await put([{ provider: "CBE", accountNumber: "1" }]);
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { message: "A CBE account number has 13 digits" });
});

test("importing uses that account, disconnecting returns to the one made here", async () => {
  await webOrganizer();
  const { buyer } = await newOrganizer(10);
  const own = String((await accountOf(10)).ownOrganizerId);
  const imported = await connect(buyer, "web@example.com");
  assert.equal(imported.status, 200);
  assert.equal(imported.body.me.madeInTelegram, false);
  assert.equal(String((await accountOf(10)).ownOrganizerId), own);

  const token = imported.body.organizerToken;
  const seen = (await getOrganizer(token)).body.organizer;
  assert.equal(seen.madeInTelegram, false);
  assert.equal(seen.organizationName, "Web Events");
  assert.equal(seen.approval.state, "not_needed");
  assert.equal((await patchOrganizer(token, { phone: "0911000001" })).status, 403);
  const payment = await savePayment(token);
  assert.equal(payment.status, 403);
  assert.match(payment.body.message, /paysso\.et/);

  const back = await disconnect(buyer);
  assert.equal(back.status, 200);
  assert.equal(String((await accountOf(10)).organizerUserId), own);
  assert.equal(back.body.me.madeInTelegram, true);
  assert.equal((await disconnect(buyer)).status, 400);
  assert.equal(String((await accountOf(10)).organizerUserId), own);
});

test("making an organizer account again switches back to it", async () => {
  await webOrganizer();
  const { buyer } = await newOrganizer(11);
  await connect(buyer, "web@example.com");
  const answer = await makeOrganizer(buyer);
  assert.equal(answer.body.me.madeInTelegram, true);
  assert.equal((await organizers()).length, 2);
});

test("an organizer made here is never treated as a temporary buyer", async () => {
  const { buyer } = await newOrganizer(12);
  const account = await accountOf(12);
  const real = await UserModel.create({ email: "real@example.com", password: await bcrypt.hash(PASSWORD, 4) });
  assert.equal(await moveOrders(account.ownOrganizerId, real._id), 0);
  await finishRetiring({ _id: account._id, userId: real._id, retiring: account.ownOrganizerId });
  assert.equal((await UserModel.findById(account.ownOrganizerId).lean()).deletedAt, null);
  assert.equal((await connect(buyer, "tg-org-12@telegram.invalid")).status, 401);
});

test("a sale of the own event reaches the person once, whichever account is in use", async () => {
  await webOrganizer();
  const { buyer } = await newOrganizer(13);
  const account = await accountOf(13);
  const sell = async (orderNo) => {
    const profile = await AdminProfile.findOne({ userId: account.ownOrganizerId }).lean();
    const seeded = await seedEvent({ price: 10 });
    await (await import("../models/events.model.js")).Event.updateOne({ _id: seeded.event._id }, { adminId: profile._id });
    const order = await UserTicketModel.create({
      userId: account.userId, ticketId: seeded.tier._id, orderNo, quantity: 1, totalAmount: 10, status: "paid", isVerified: true,
    });
    await orderPaid(order._id);
    await orderPaid(order._id);
  };
  await sell("A-1");
  assert.equal(await TelegramMessage.countDocuments({ kind: "sold" }), 1);
  await connect(buyer, "web@example.com");
  await sell("A-2");
  assert.equal(await TelegramMessage.countDocuments({ kind: "sold" }), 2);
});

test("creating organizers is limited per Telegram person", async () => {
  const { token } = await signIn(99);
  let last;
  for (let i = 0; i < 21; i += 1) last = await makeOrganizer(token);
  assert.equal(last.status, 429);
});
