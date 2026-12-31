import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.API_KEY ||= "test";
const { reserveTable, payReservation, cancelHold, checkInGuest } = await import("../service/clubBooking.service.js");
const catalog = await import("../service/clubCatalog.service.js");
const { ClubModel } = await import("../models/club.model.js");
const { ClubTableModel, ReservationModel } = await import("../models/reservation.model.js");
const { UserModel } = await import("../models/user.model.js");
const { tonight, nightProblem } = await import("../utils/clubNight.js");

const id = () => String(new mongoose.Types.ObjectId());
let mongo;
let owner;
let club;
let table;
let receipts = 0;
before(async () => { mongo = await startTestMongo(); await ReservationModel.init(); });
after(async () => { await mongo.stop(); });
beforeEach(async () => {
  await Promise.all([ClubModel, ClubTableModel, ReservationModel, UserModel].map((m) => m.deleteMany({})));
  owner = await UserModel.create({ email: "c@x.test", password: "x", role: "club_owner" });
  club = await ClubModel.create({ owner: owner._id, name: "Test Club", paymentMethods: [{ provider: "Telebirr", accountNumber: "0911223344", receiverName: "Selam" }] });
  table = await ClubTableModel.create({ club: club._id, name: "VIP 1", capacity: 4, price: 500 });
});

const book = (user = id(), extra = {}) =>
  reserveTable(user, club._id, { tableId: table._id, night: tonight(), partySize: 2, phone: "0911000000", guestName: "Abebe", ...extra });
const receipt = (extra = {}) => ({
  verify: async () => ({ receipt: { transactionStatus: "Completed", creditedPartyName: "Selam", settledAmount: "500 Birr", receiptNo: `R${++receipts}`, ...extra } }),
});
const LINK = { receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/ABC123" };
const rejects = (promise, pattern) => assert.rejects(promise, pattern);

test("nights run in Addis time and cannot be past or too far out", () => {
  const now = Date.parse("2026-12-11T00:00:00Z"); // 3am on the 11th in Addis
  assert.equal(tonight(now), "2026-12-10");
  assert.match(nightProblem("2026-12-09", {}, now), /passed/);
  assert.match(nightProblem("2027-06-01", {}, now), /60 days/);
  assert.match(nightProblem("2026-02-31", {}, now), /date/);
  assert.match(nightProblem("2026-12-13", { openingHours: [{ day: 0, isOpen: false }] }, now), /closed/);
});

test("one table is booked once per night, and an unpaid hold frees it", async () => {
  const user = id();
  const first = await book(user);
  assert.equal(first.status, "pending");
  assert.equal(first.amount, 500);
  await rejects(book(), /took that table/);
  await rejects(book(user), /already have/);
  assert.equal((await catalog.clubDetail(club._id, tonight())).tables[0].taken, true);
  await cancelHold(user, first._id);
  assert.equal((await book()).status, "pending");
});

test("an expired hold frees the table, and a late payment counts only if it is still free", async () => {
  const user = id();
  const later = Date.now() + 3600e3;
  // The night an hour from now: "tonight" ends in the morning, maybe before then.
  const night = tonight(later);
  const held = await book(user, { night });
  const { expireHolds } = await import("../service/clubBooking.service.js");
  await expireHolds(new Date(later));
  const other = id();
  const second = await book(other, { night });
  await ReservationModel.updateOne({ _id: second._id }, { holdExpiresAt: new Date(later + 3600e3) });
  await rejects(payReservation(user, held._id, LINK, { ...receipt(), now: later }), /Someone else booked/);
  await cancelHold(other, second._id);
  assert.equal((await payReservation(user, held._id, LINK, { ...receipt(), now: later })).status, "confirmed");
});

test("paying checks the amount and the receiver, and a receipt works once", async () => {
  const user = id();
  const held = await book(user);
  await rejects(payReservation(user, held._id, LINK, receipt({ settledAmount: 100 })), /costs 500/);
  await rejects(payReservation(user, held._id, LINK, receipt({ creditedPartyName: "Other" })), /not sent to this club/);
  await rejects(payReservation(id(), held._id, LINK, receipt()), /not found/);
  const paid = await payReservation(user, held._id, LINK, receipt({ receiptNo: "SAME" }));
  assert.equal(paid.status, "confirmed");
  assert.match(paid.qrCode, /^data:image/);
  const other = id();
  const second = await ClubTableModel.create({ club: club._id, name: "VIP 2", capacity: 4, price: 500 });
  const held2 = await book(other, { tableId: second._id });
  await rejects(payReservation(other, held2._id, LINK, receipt({ receiptNo: "SAME" })), /already been used/);
});

test("the door admits a paid reservation once, on its night", async () => {
  const user = id();
  const held = await book(user);
  await rejects(checkInGuest(club, held.reservationNo), /not paid/);
  await payReservation(user, held._id, LINK, receipt());
  await rejects(checkInGuest(club, held.reservationNo, Date.now() + 3 * 86400e3), /passed/);
  await rejects(checkInGuest({ _id: id() }, held.reservationNo), /at your club/);
  assert.equal((await checkInGuest(club, held.reservationNo)).status, "checked_in");
  await rejects(checkInGuest(club, held.reservationNo), /already used/);
  const { totals } = await catalog.clubReservations(owner._id);
  assert.deepEqual(totals, { reservations: 1, guests: 2, revenue: 500, arrived: 1 });
});

test("only real clubs with tables are listed, and hiding one stops bookings", async () => {
  await ClubModel.create({ owner: id(), name: "Empty" });
  const listed = await catalog.listClubs();
  assert.deepEqual(listed.map((c) => [c.name, c.tables, c.fromPrice]), [["Test Club", 1, 500]]);
  assert.equal(listed[0].paymentMethods, undefined);
  await catalog.setClubActive({ user: { id: id(), role: "super_admin" }, headers: {} }, club._id, false);
  assert.deepEqual(await catalog.listClubs(), []);
  await rejects(book(), /not taking/);
});

test("an owner manages tables and accounts with checked values", async () => {
  await rejects(catalog.addTable(owner._id, { name: "X" }), /needs a name, a number/);
  await rejects(catalog.addTable(owner._id, { name: "X", capacity: -1, price: 1 }), /capacity/);
  await rejects(catalog.updateClub(owner._id, { paymentMethods: [{ provider: "PayPal" }] }), /Each account/);
  await catalog.removeTable(owner._id, table._id);
  assert.deepEqual(await catalog.ownerTables(owner._id), []);
});

test("holds are capped, and a club without an account cannot sell a table", async () => {
  const user = id();
  for (let day = 0; day < 3; day++) await book(user, { night: tonight(Date.now() + day * 86400e3) });
  await rejects(book(user, { night: tonight(Date.now() + 4 * 86400e3) }), /other reservations first/);
  await rejects(catalog.updateClub(owner._id, { paymentMethods: [] }), /account guests can pay into/);
  await ClubModel.updateOne({ _id: club._id }, { paymentMethods: [] });
  await rejects(book(), /cannot take payments/);
});

test("the owner can mark an unpaid reservation as paid, and only their own", async () => {
  const held = await book();
  const stranger = await UserModel.create({ email: "d@x.test", password: "x", role: "club_owner" });
  await ClubModel.create({ owner: stranger._id, name: "Other" });
  const as = (user) => ({ user: { id: String(user._id), role: "club_owner" }, headers: {} });
  await rejects(catalog.ownerConfirm(as(stranger), held._id), /Only an unpaid/);
  assert.equal((await catalog.ownerConfirm(as(owner), held._id)).status, "confirmed");
  await rejects(catalog.ownerConfirm(as(owner), held._id), /Only an unpaid/);
});

test("a CBE reference typed with or without its prefix counts as the same receipt", async () => {
  const { isReceiptUsed } = await import("../service/receiptUsage.service.js");
  const held = await book();
  await ReservationModel.updateOne({ _id: held._id }, { referenceId: "CBE-FT123ABC" });
  assert.equal(await isReceiptUsed("ft123abc"), true);
  assert.equal(await isReceiptUsed("CBE-FT123ABC", { exceptId: held._id }), false);
});
