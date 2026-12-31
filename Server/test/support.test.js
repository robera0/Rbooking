import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Payout } from "../models/payout.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { UserModel } from "../models/user.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { recordPayout, voidPayout, updateContact, sendPasswordLink, signOutEverywhere } from "../service/support.service.js";

const req = { user: { id: String(new mongoose.Types.ObjectId()), role: "super_admin", email: "root@x.test" }, headers: {} };
const rejects = (promise, status) => assert.rejects(promise, (e) => e.statusCode === status);
let mongo;
let organizer;
let user;
before(async () => {
  mongo = await startTestMongo();
  organizer = await AdminProfile.create({ userId: new mongoose.Types.ObjectId(), firstName: "A", lastName: "B", phone: "0900000000", email: "o@x.test", organizationName: "Org" });
  user = await UserModel.create({ email: "buyer@x.test", password: "x", refreshTokens: [{ token: "t" }] });
  await UserModel.create({ email: "taken@x.test", password: "x" });
  await ProfileModel.create({ userId: user._id, fullName: "Buyer", username: "buyer" });
});
after(async () => { await mongo.stop(); });

test("a payout is recorded once, audited, and can be removed with a reason", async () => {
  await rejects(recordPayout(req, organizer._id, { amount: -5 }), 400);
  const { id } = await recordPayout(req, organizer._id, { amount: "250", reference: "TX1" });
  await rejects(recordPayout(req, organizer._id, { amount: 250, reference: "TX1" }), 409);
  await rejects(voidPayout(req, id, {}), 400);
  await voidPayout(req, id, { reason: "typed twice" });
  assert.equal((await Payout.findById(id)).status, "void");
  assert.equal(await AuditLog.countDocuments({ action: /^payout\./ }), 2);
});

test("a user's email and phone can be fixed", async () => {
  await rejects(updateContact(req, user._id, { email: "junk" }), 400);
  await rejects(updateContact(req, user._id, { email: "taken@x.test" }), 409);
  await updateContact(req, user._id, { email: "new@x.test", phone: "0911223344" });
  assert.equal((await UserModel.findById(user._id)).email, "new@x.test");
  assert.equal((await ProfileModel.findOne({ userId: user._id })).phone, "0911223344");
});

test("a password link can be sent and every session ended", async () => {
  const sent = [];
  await sendPasswordLink(req, user._id, { send: async (mail) => sent.push(mail.to) });
  assert.deepEqual(sent, ["new@x.test"]);
  await signOutEverywhere(req, user._id);
  assert.equal((await UserModel.findById(user._id)).refreshTokens.length, 0);
});
