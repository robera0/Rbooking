import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { GenericEvent } from "../models/events.model.js";
import { Invitation } from "../models/invitation.model.js";
import { createGuestInvitations } from "../service/invitation.service.js";
import { scanAnyTicket } from "../service/superAdminScan.service.js";

describe("super admin invitations", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
    await Invitation.init();
  });
  after(async () => {
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([AdminProfile, GenericEvent, Invitation].map((m) => m.deleteMany({})));
  });

  const oid = () => new mongoose.Types.ObjectId();
  const setup = async () => {
    const profile = await AdminProfile.create({ userId: oid(), firstName: "O", lastName: "W", phone: "0911", email: "i@example.com", organizationName: "Org" });
    const event = await GenericEvent.create({ adminId: profile._id, name: "Jazz", status: "published", links: { venues: { name: "Hall" } }, invitation: { enabled: false } });
    return { profile, event };
  };

  test("for any event, owned by its organizer, and the gate accepts them", async () => {
    const { profile, event } = await setup();
    const superUser = oid();
    const out = await createGuestInvitations(String(event._id), superUser, { guestNames: ["Selam", "Abel"], quantity: 2 }, { allEvents: true });
    assert.equal(out.invitations.length, 2);
    assert.equal(String(out.invitations[0].adminId), String(profile._id));
    const scan = await scanAnyTicket(out.invitations[0].ticketId, superUser);
    assert.deepEqual([scan.type, scan.holder.name], ["invitation", "Selam"]);
  });

  test("an organizer still cannot make them for someone else's event", async () => {
    const { event } = await setup();
    const other = await AdminProfile.create({ userId: oid(), firstName: "X", lastName: "Y", phone: "0912", email: "x@example.com", organizationName: "Other" });
    await assert.rejects(
      () => createGuestInvitations(String(event._id), other.userId, { guestName: "A", quantity: 1 }),
      (e) => e.status === 403,
    );
  });
});
