import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { DEFAULT_LIMITS, resolveLimits, validateLimits } from "../utils/platformLimits.js";
import { forgetLimits, getLimits, saveSettings } from "../service/platformLimits.service.js";
import { PlatformSetting } from "../models/platformSetting.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { remainingFreeAllowance } from "../service/freeTickets.service.js";
import { ticketsForAmount, receiptAge } from "../service/doorSale.service.js";
import { amountPaidMatches } from "../utils/amount.js";

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(async () => {
  await mongo.stop();
});
beforeEach(async () => {
  await PlatformSetting.collection.deleteMany({});
  await AuditLog.collection.deleteMany({});
  forgetLimits();
});

const req = { user: { id: String(new mongoose.Types.ObjectId()), role: "super_admin" }, headers: {} };

test("with nothing saved the old fixed values apply", async () => {
  assert.deepEqual(await getLimits(), DEFAULT_LIMITS);
  assert.equal(DEFAULT_LIMITS.freeTicketsPerEvent, 4);
  assert.equal(DEFAULT_LIMITS.holdMinutes, 30);
});

test("bad stored values are ignored", () => {
  assert.equal(resolveLimits({ holdMinutes: -1 }).holdMinutes, 30);
  assert.equal(resolveLimits({ holdMinutes: "60" }).holdMinutes, 30);
});

test("out of range and unknown settings are refused", () => {
  assert.match(validateLimits({ holdMinutes: 1 }).error, /from 5 to 1440/);
  assert.match(validateLimits({ nope: 1 }).error, /Unknown/);
  assert.match(validateLimits([]).error, /Nothing/);
});

test("a saved value takes effect and is audited with before and after", async () => {
  const saved = await saveSettings(req, { commissionRate: 0.08, limits: { freeTicketsPerEvent: 2 } });
  assert.equal(saved.commissionRate, 0.08);
  assert.equal(saved.limits.freeTicketsPerEvent, 2);
  assert.equal(await remainingFreeAllowance(req.user.id, new mongoose.Types.ObjectId()), 2);
  const log = await AuditLog.findOne({ action: "settings.update" }).lean();
  assert.equal(log.metadata.before.limits.freeTicketsPerEvent, 4);
  assert.equal(log.metadata.after.commissionRate, 0.08);
});

test("a refused change saves nothing", async () => {
  await assert.rejects(saveSettings(req, { commissionRate: 2 }), /between/);
  await assert.rejects(saveSettings(req, {}), /Nothing/);
  assert.equal(await PlatformSetting.countDocuments(), 0);
});

test("door-sale and payment rules accept the chosen limits", () => {
  assert.equal(ticketsForAmount(3000, 100), null);
  assert.equal(ticketsForAmount(3000, 100, 40), 30);
  assert.equal(amountPaidMatches("800 Birr", 790), false);
  assert.equal(amountPaidMatches("800 Birr", 790, 10), true);
  const twoDaysOld = { paymentDate: new Date(Date.now() - 48 * 3600_000).toISOString() };
  assert.equal(receiptAge(twoDaysOld, Date.now(), 72), receiptAge({ paymentDate: new Date().toISOString() }));
});
