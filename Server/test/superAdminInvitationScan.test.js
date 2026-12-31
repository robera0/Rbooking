import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { GenericEvent } from "../models/events.model.js";
import { Invitation } from "../models/invitation.model.js";
import { scanAnyTicket } from "../service/superAdminScan.service.js";
import { checkInInvitation } from "../service/invitation.service.js";

describe("super admin scans invitations", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
  });
  after(async () => {
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([GenericEvent, Invitation].map((m) => m.deleteMany({})));
  });

  const oid = () => new mongoose.Types.ObjectId();
  const setup = async (isVerified = true) => {
    const event = await GenericEvent.create({ adminId: oid(), name: "Jazz", status: "published", links: { venues: { name: "Hall" } } });
    await Invitation.collection.insertOne({ eventId: event._id, ticketId: "INV-abc", guestName: "Selam", orderId: "O1", qrCode: "x", isVerified, isChecked: false, scanCount: 0 });
    return event;
  };

  test("checks a guest in for an event they do not own, once", async () => {
    await setup();
    const first = await scanAnyTicket("INV-abc", oid());
    assert.deepEqual([first.type, first.outcome, first.holder.name, first.event.name], ["invitation", "checked_in", "Selam", "Jazz"]);
    assert.equal((await scanAnyTicket("INV-abc", oid())).outcome, "already_scanned");
  });

  test("another event's scope refuses it without checking it in", async () => {
    await setup();
    await assert.rejects(() => scanAnyTicket("INV-abc", oid(), String(oid())), /different event/);
    assert.equal((await Invitation.findOne().lean()).isChecked, false);
  });

  test("an unverified invitation is refused", async () => {
    await setup(false);
    await assert.rejects(() => scanAnyTicket("INV-abc", oid()), /not valid/);
  });

  test("an organizer still cannot scan another organizer's invitation", async () => {
    await setup();
    await assert.rejects(() => checkInInvitation("INV-abc", oid()), /another organizer/);
  });

  test("an unknown code is still reported as a missing ticket", async () => {
    await assert.rejects(() => scanAnyTicket("NOPE", oid()), /not found/i);
  });
});
