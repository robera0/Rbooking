import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { normalizeForm, readAnswers } = await import("../utils/registrationForm.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { purchaseTicket, getFormResponses } = await import("../controllers/ticket.controller.js");
const { default: redisClient } = await import("../config/redis.js");

const FORM = {
  enabled: true,
  fields: [
    { id: "name", type: "short", label: "Full name", required: true },
    { id: "size", type: "single", label: "T-shirt size", required: true, options: ["S", "M"] },
    { id: "diet", type: "long", label: "Dietary needs", required: false },
    { id: "rules", type: "checkbox", label: "I agree", required: true },
  ],
};
const good = { name: "Selam", size: "M", rules: true };

test("blank questions and one-option choices are dropped; no questions means off", () => {
  const form = normalizeForm({ enabled: true, fields: [{ label: "  " }, { type: "single", label: "Pick", options: ["a"] }, { type: "nope", label: "Name" }] });
  assert.deepEqual(form.fields.map((f) => [f.label, f.type]), [["Name", "short"]]);
  assert.equal(normalizeForm({ enabled: true, fields: [] }).enabled, false);
  assert.equal(normalizeForm(undefined).enabled, false);
});

test("answers are needed for every ticket, with required ones filled", () => {
  const form = normalizeForm(FORM);
  assert.match(readAnswers(form, [good], 2).error, /all 2 guests/);
  const bad = readAnswers(form, [good, { ...good, name: " " }], 2);
  assert.deepEqual([bad.person, bad.fieldId], [2, "name"]);
  assert.equal(readAnswers(form, [{ ...good, size: "XXL" }], 1).fieldId, "size");
  assert.equal(readAnswers(form, [{ ...good, rules: false }], 1).fieldId, "rules");
  const ok = readAnswers(form, [{ ...good, extra: "ignored" }], 1);
  assert.deepEqual(ok.attendees[0].answers.map((a) => a.fieldId), ["name", "size", "diet", "rules"]);
});

describe("buying with a form (database)", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
  });
  after(async () => {
    redisClient.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([UserTicketModel, TicketModel, GenericEvent, AdminProfile].map((m) => m.deleteMany({})));
  });

  const oid = () => new mongoose.Types.ObjectId();
  const setup = async (registrationForm) => {
    const owner = oid();
    const profile = await AdminProfile.create({ userId: owner, firstName: "O", lastName: "W", phone: "0911", email: "f@example.com", organizationName: "Org" });
    const event = await GenericEvent.create({ adminId: profile._id, name: "Jazz", status: "published", links: { venues: { name: "Hall" } }, ...(registrationForm && { registrationForm }) });
    const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 500, totalQuantity: 10, availableQuantity: 10 });
    return { owner, event, tier };
  };
  const call = (handler, req) =>
    new Promise((resolve, reject) => {
      let status = 200;
      const res = {
        status(c) { status = c; return this; },
        json(b) { resolve({ status, body: JSON.parse(JSON.stringify(b)) }); return this; },
      };
      handler(req, res, reject);
    });
  const buy = (tier, body) =>
    call(purchaseTicket, { user: { id: String(oid()) }, params: { ticketId: String(tier._id) }, body: { phone: "+251911223344", ...body } });

  test("an event without a form sells as before, several at once", async () => {
    const { tier } = await setup();
    assert.equal((await buy(tier, { quantity: 3 })).status, 201);
    assert.equal((await UserTicketModel.findOne().lean()).attendees, undefined);
  });

  test("missing answers refuse the order and take no seats", async () => {
    const { tier } = await setup(normalizeForm(FORM));
    const out = await buy(tier, { quantity: 2, attendees: [good] });
    assert.equal(out.status, 400);
    assert.equal((await TicketModel.findById(tier._id)).availableQuantity, 10);
    assert.equal(await UserTicketModel.countDocuments(), 0);
  });

  test("answers are saved per person and keep their wording after the form changes", async () => {
    const { owner, event, tier } = await setup(normalizeForm(FORM));
    assert.equal((await buy(tier, { quantity: 2, attendees: [good, { ...good, name: "Abel" }] })).status, 201);
    await GenericEvent.updateOne({ _id: event._id }, { registrationForm: { enabled: true, fields: [{ id: "name", type: "short", label: "New wording" }] } });
    const out = await call(getFormResponses, { user: { id: String(owner) }, params: { eventId: String(event._id) } });
    assert.equal(out.body.responses.length, 2);
    assert.equal(out.body.responses[0].paid, false);
    assert.deepEqual(out.body.responses.map((r) => r.answers[0].value), ["Selam", "Abel"]);
    assert.equal(out.body.responses[0].answers[0].label, "Full name");
  });

  test("another organizer cannot read the answers", async () => {
    const { event } = await setup(normalizeForm(FORM));
    const out = await call(getFormResponses, { user: { id: String(oid()) }, params: { eventId: String(event._id) } });
    assert.equal(out.status, 404);
  });
});
