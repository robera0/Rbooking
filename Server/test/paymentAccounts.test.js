import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { GenericEvent } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { getExpectedReceiver } from "../service/receiver.service.js";
import { sellAtDoor } from "../service/doorSale.service.js";
import {
  hasPaidEventsOnSale,
  hasPayableAccount,
  paidIntoSwitchedOff,
} from "../service/paymentAccounts.service.js";

const account = (extra = {}) => ({ provider: "Telebirr", accountNumber: "0911", receiverName: "Selam", ...extra });

test("an account with no setting is on; CBE only counts when it can be verified", () => {
  assert.equal(hasPayableAccount([account()]), true);
  assert.equal(hasPayableAccount([account({ isActive: false })]), false);
  assert.equal(hasPayableAccount([account({ provider: "CBE" })], false), false);
  assert.equal(hasPayableAccount([account({ provider: "CBE" })], true), true);
});

test("warns only when every account that fits the receipt is off", () => {
  assert.equal(paidIntoSwitchedOff("Selam", [account({ isActive: false })], "Telebirr"), true);
  assert.equal(paidIntoSwitchedOff("Selam", [account({ isActive: false }), account()], "Telebirr"), false);
  assert.equal(paidIntoSwitchedOff("Other", [account({ isActive: false })], "Telebirr"), false);
});

describe("payment account switch (database)", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
  });
  after(async () => {
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([AdminProfile, GenericEvent, TicketModel, UserTicketModel].map((m) => m.deleteMany({})));
  });

  const setup = async (start) => {
    const userId = new mongoose.Types.ObjectId();
    const profile = await AdminProfile.create({ userId, firstName: "O", lastName: "W", phone: "0911", email: "p@example.com", organizationName: "Org", paymentMethods: [account({ isActive: false })] });
    const event = await GenericEvent.create({ adminId: profile._id, name: "Jazz", status: "published", links: { venues: { name: "Hall" } }, ...(start && { dates: { start: { dateTime: start } } }) });
    const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 500, totalQuantity: 9, availableQuantity: 9 });
    return { userId, profile, tier };
  };

  test("paid events count as on sale until they end", async () => {
    const live = await setup(new Date(Date.now() + 86400000));
    assert.equal(await hasPaidEventsOnSale(live.userId, live.profile._id), true);
    await GenericEvent.updateMany({}, { "dates.start.dateTime": new Date(Date.now() - 2 * 86400000) });
    assert.equal(await hasPaidEventsOnSale(live.userId, live.profile._id), false);
  });

  test("money already sent to a switched-off account is still accepted", async () => {
    const o = await setup();
    const expected = await getExpectedReceiver({ ticketId: o.tier });
    assert.deepEqual(expected.receiverNames, ["Selam"]);
    const sale = await sellAtDoor(
      { staffUserId: o.userId, ticketId: o.tier._id, receiptInput: "https://transactioninfo.ethiotelecom.et/r/1" },
      { verify: async () => ({ receipt: { transactionStatus: "Completed", creditedPartyName: "Selam", settledAmount: 500, receiptNo: "OFF1", paymentDate: new Date().toISOString() } }) },
    );
    assert.equal(sale.accountOff, true);
  });
});
