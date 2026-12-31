import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { GenericEvent } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import {
  DOOR_RECEIPT_MAX_AGE_MS,
  DoorSaleError,
  doorSaleOptions,
  parseReceiptTime,
  receiptAge,
  sellAtDoor,
  ticketsForAmount,
} from "../service/doorSale.service.js";

describe("door sale helpers", () => {
  test("whole-number ticket counts only", () => {
    assert.equal(ticketsForAmount("500 Birr", 500), 1);
    assert.equal(ticketsForAmount("1,500.00 Birr", 500), 3);
    assert.equal(ticketsForAmount(700, 500), null);
    assert.equal(ticketsForAmount(0, 500), null);
    assert.equal(ticketsForAmount("abc", 500), null);
    assert.equal(ticketsForAmount(500 * 21, 500), null);
  });

  test("reads Addis-time receipt dates in common formats", () => {
    assert.equal(parseReceiptTime("30-11-2026 14:32:11").toISOString(), "2026-11-30T11:32:11.000Z");
    assert.equal(parseReceiptTime("30/11/2026 14:32").toISOString(), "2026-11-30T11:32:00.000Z");
    assert.equal(parseReceiptTime("2026-11-30 14:32:11").toISOString(), "2026-11-30T11:32:11.000Z");
    assert.equal(parseReceiptTime("2026-11-30T11:32:11Z").toISOString(), "2026-11-30T11:32:11.000Z");
    assert.equal(parseReceiptTime("garbage"), null);
  });

  test("recent, old and unknown receipts", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const at = (ms) => ({ paymentDate: new Date(now - ms).toISOString() });
    assert.equal(receiptAge(at(60 * 1000), now), "recent");
    assert.equal(receiptAge(at(DOOR_RECEIPT_MAX_AGE_MS - 1000), now), "recent");
    assert.equal(receiptAge(at(DOOR_RECEIPT_MAX_AGE_MS + 1000), now), "old");
    assert.equal(receiptAge({}, now), "unknown");
  });
});

describe("door sale (database)", () => {
  let mongo;
  before(async () => {
    mongo = await startTestMongo();
    await UserTicketModel.init();
  });
  after(async () => {
    await mongo.stop();
  });
  beforeEach(async () => {
    await Promise.all([AdminProfile, GenericEvent, TicketModel, UserTicketModel].map((m) => m.deleteMany({})));
  });

  const oid = () => new mongoose.Types.ObjectId();
  let seq = 0;
  const organizer = async (price = 500, available = 50) => {
    const profile = await AdminProfile.create({
      userId: oid(),
      firstName: "O",
      lastName: "W",
      phone: "0911",
      email: `o${++seq}@example.com`,
      organizationName: "Org",
      paymentMethods: [{ provider: "Telebirr", accountNumber: "0911223344", receiverName: "Selam Tadesse" }],
    });
    const event = await GenericEvent.create({
      adminId: profile._id,
      name: "Jazz",
      status: "published",
      links: { venues: { name: "Hall" } },
    });
    const tier = await TicketModel.create({
      eventId: event._id,
      name: "Regular",
      price,
      totalQuantity: available,
      availableQuantity: available,
    });
    return { profile, event, tier, staff: profile.userId };
  };
  const stub = (overrides = {}) => async () => ({
    receipt: {
      transactionStatus: "Completed",
      creditedPartyName: "Selam Tadesse",
      settledAmount: "1,000 Birr",
      receiptNo: `R${++seq}`,
      paymentDate: new Date().toISOString(),
      ...overrides,
    },
  });
  const sell = (o, verify, input = "https://transactioninfo.ethiotelecom.et/receipt/ABC123") =>
    sellAtDoor({ staffUserId: o.staff, ticketId: o.tier._id, receiptInput: input }, { verify });
  const code = (promise) =>
    promise.then(
      () => assert.fail("expected the sale to be refused"),
      (e) => {
        assert.ok(e instanceof DoorSaleError, e.message);
        return e.code;
      },
    );

  test("a valid receipt sells the tickets and checks them in", async () => {
    const o = await organizer();
    const sale = await sell(o, stub());
    assert.equal(sale.quantity, 2);
    assert.equal(sale.total, 1000);
    const saved = await UserTicketModel.findOne({ orderNo: sale.orderNo }).lean();
    assert.equal(saved.channel, "door");
    assert.equal(saved.status, "paid");
    assert.equal(saved.checked.checkedIn, true);
    assert.equal((await TicketModel.findById(o.tier._id)).availableQuantity, 48);
  });

  test("scanning the real receipt QR looks up that receipt's page", async () => {
    const o = await organizer();
    let asked;
    const verify = async (url) => {
      asked = url;
      return stub()();
    };
    await sell(o, verify, "ODAxODAwMDIwNjAxMDI5MTAyMDEzMTgxMjQwMDBBNDQ0YzMzMzgzMjM2NTk1NzMzNDc2MzA0NkI1MA==");
    assert.equal(asked, "https://transactioninfo.ethiotelecom.et/receipt/DL3826YW3G");
  });

  test("the same receipt cannot be used twice", async () => {
    const o = await organizer();
    const verify = stub({ receiptNo: "SAME" });
    await sell(o, verify);
    assert.equal(await code(sell(o, verify)), "RECEIPT_ALREADY_USED");
    assert.equal((await TicketModel.findById(o.tier._id)).availableQuantity, 48);
  });

  test("two scans of one receipt at once sell only once", async () => {
    const o = await organizer();
    const verify = stub({ receiptNo: "RACE" });
    const results = await Promise.allSettled([sell(o, verify), sell(o, verify)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await UserTicketModel.countDocuments({}), 1);
    assert.equal((await TicketModel.findById(o.tier._id)).availableQuantity, 48);
  });

  test("a CBE receipt link sells against the organizer's CBE account", async () => {
    const o = await organizer();
    await AdminProfile.updateOne(
      { _id: o.profile._id },
      { $push: { paymentMethods: { provider: "CBE", accountNumber: "1000123457441", receiverName: "Selam Tadesse" } } },
    );
    const verifyCbe = async () => ({
      receipt: { transactionStatus: "Completed", creditedPartyName: "Selam Tadesse", receiverAccount: "1****7441", settledAmount: 500, receiptNo: "C1", paymentDate: new Date().toISOString() },
    });
    const input = "https://mbreciept.cbe.com.et/abc123XYZ";
    const args = { staffUserId: o.staff, ticketId: o.tier._id, receiptInput: input };
    const sale = await sellAtDoor(args, { verifyCbe });
    const saved = await UserTicketModel.findOne({ orderNo: sale.orderNo }).lean();
    assert.equal(saved.referenceId, "CBE-C1");
    assert.equal(saved.paidTo.provider, "CBE");
    assert.equal(await code(sellAtDoor(args, { verifyCbe })), "RECEIPT_ALREADY_USED");
  });

  test("a CBE receipt is refused when the organizer has no CBE account", async () => {
    const o = await organizer();
    assert.equal(await code(sell(o, stub(), "https://mbreciept.cbe.com.et/abc123XYZ")), "NO_ACCOUNT");
  });

  test("a payment to someone else is refused", async () => {
    const o = await organizer();
    assert.equal(await code(sell(o, stub({ creditedPartyName: "Other Person" }))), "WRONG_RECEIVER");
  });

  test("an amount that is not whole tickets is refused", async () => {
    const o = await organizer();
    assert.equal(await code(sell(o, stub({ settledAmount: "700 Birr" }))), "AMOUNT_MISMATCH");
  });

  test("a receipt older than a day is refused, a day-old-less one is fine", async () => {
    const o = await organizer();
    const old = new Date(Date.now() - DOOR_RECEIPT_MAX_AGE_MS - 60_000).toISOString();
    assert.equal(await code(sell(o, stub({ paymentDate: old }))), "RECEIPT_TOO_OLD");
    const yesterday = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
    assert.equal((await sell(o, stub({ paymentDate: yesterday }))).quantity, 2);
  });

  test("a receipt with no readable time is accepted and flagged", async () => {
    const o = await organizer();
    const sale = await sell(o, async () => ({
      receipt: { transactionStatus: "Completed", creditedPartyName: "Selam Tadesse", settledAmount: "500 Birr", receiptNo: "NOTIME" },
    }));
    assert.equal(sale.timeKnown, false);
  });

  test("not enough tickets left refuses and sells nothing", async () => {
    const o = await organizer(500, 1);
    assert.equal(await code(sell(o, stub())), "SOLD_OUT");
    assert.equal(await UserTicketModel.countDocuments({}), 0);
    assert.equal((await TicketModel.findById(o.tier._id)).availableQuantity, 1);
  });

  test("an incomplete payment and a failed lookup are refused", async () => {
    const o = await organizer();
    assert.equal(await code(sell(o, stub({ transactionStatus: "Failed" }))), "NOT_COMPLETED");
    assert.equal(await code(sell(o, async () => ({ error: "bad" }))), "RECEIPT_LOOKUP_FAILED");
    assert.equal(await code(sell(o, stub(), "no link here")), "INVALID_LINK");
  });

  test("another organizer's staff cannot sell for this event", async () => {
    const a = await organizer();
    const b = await organizer();
    const err = await code(
      sellAtDoor({ staffUserId: b.staff, ticketId: a.tier._id, receiptInput: "https://transactioninfo.ethiotelecom.et/r/1" }, { verify: stub() }),
    );
    assert.equal(err, "NOT_YOUR_EVENT");
  });

  test("the super admin can sell for any organizer, paid to that organizer", async () => {
    const o = await organizer();
    const superUser = oid();
    const sale = await sellAtDoor(
      { staffUserId: superUser, ticketId: o.tier._id, receiptInput: "https://transactioninfo.ethiotelecom.et/r/1", allEvents: true },
      { verify: stub() },
    );
    assert.equal(sale.quantity, 2);
    const saved = await UserTicketModel.findOne({ orderNo: sale.orderNo }).lean();
    assert.equal(String(saved.soldBy), String(superUser));
    const wrong = await code(
      sellAtDoor(
        { staffUserId: superUser, ticketId: o.tier._id, receiptInput: "https://transactioninfo.ethiotelecom.et/r/2", allEvents: true },
        { verify: stub({ creditedPartyName: "Somebody Else" }) },
      ),
    );
    assert.equal(wrong, "WRONG_RECEIVER");
  });

  test("super admin options cover every organizer and name them", async () => {
    await organizer();
    await organizer();
    const events = await doorSaleOptions(oid(), { allEvents: true });
    assert.equal(events.length, 2);
    assert.equal(events[0].organizer, "Org");
  });

  test("options list only the organizer's published events with paid tiers", async () => {
    const a = await organizer();
    await organizer();
    await TicketModel.create({ eventId: a.event._id, name: "Free", price: 0, totalQuantity: 5, availableQuantity: 5 });
    const events = await doorSaleOptions(a.staff);
    assert.equal(events.length, 1);
    assert.deepEqual(events[0].tiers.map((t) => t.name), ["Regular"]);
  });
});
