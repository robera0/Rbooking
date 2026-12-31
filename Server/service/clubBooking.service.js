// Booking a table: hold it, pay the club by Telebirr or CBE, prove it with the
// receipt, get a code for the door.
import mongoose from "mongoose";
import { nanoid } from "nanoid";
import QRCode from "qrcode";
import { ClubModel } from "../models/club.model.js";
import { ClubTableModel, HOLDING, ReservationModel } from "../models/reservation.model.js";
import AppError from "../errors/AppError.js";
import { nightProblem, tonight } from "../utils/clubNight.js";
import { isReceiptUsed } from "./receiptUsage.service.js";
import { cleanReceiptUrl } from "../utils/receiptUrl.js";
import { cbeLink, cleanCbeReference } from "../utils/cbeReceipt.js";
import { amountPaidMatches } from "../utils/amount.js";
import { nameMatchesAny, receiverAccountMatches, resolveReceiver } from "./receiver.service.js";
import { receiptTimestamp } from "./doorSale.service.js";
import { getLimits } from "./platformLimits.service.js";
import verifyReceipt from "./verifyRecipt.service.js";
import verifyCbeReceipt, { isCbeEnabled } from "./verifyCbe.service.js";
import { accountBlocked } from "../utils/accountState.js";

const HOUR = 3600e3;
// So one account cannot sit on a club's tables for nothing.
const MAX_UNPAID = 3;
const MAX_FREE = 3;

const payable = (methods = []) =>
  methods.filter((m) => m.accountNumber && m.receiverName && (m.provider === "Telebirr" || (m.provider === "CBE" && isCbeEnabled())));
const fail = (message, status = 400) => new AppError(message, status);
const text = (value, max) => String(value ?? "").trim().slice(0, max);

export const expireHolds = (now = new Date()) =>
  ReservationModel.updateMany({ status: "pending", holdExpiresAt: { $lte: now } }, { status: "expired" });

export async function openClub(clubId) {
  const club = mongoose.isValidObjectId(clubId) ? await ClubModel.findById(clubId).lean() : null;
  if (!club || !club.isActive || !club.acceptsReservations || (await accountBlocked(club.owner))) {
    throw fail("This club is not taking reservations", 404);
  }
  return club;
}

export const withQr = async (reservationNo) => QRCode.toDataURL(reservationNo, { width: 600, margin: 2 });

export async function reserveTable(userId, clubId, input = {}, now = Date.now()) {
  const club = await openClub(clubId);
  const problem = nightProblem(input.night, club, now);
  if (problem) throw fail(problem);
  const table = mongoose.isValidObjectId(input.tableId)
    ? await ClubTableModel.findOne({ _id: input.tableId, club: club._id, isActive: true }).lean()
    : null;
  if (!table) throw fail("Choose a table", 404);
  const partySize = Number(input.partySize);
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > table.capacity) {
    throw fail(`This table seats 1 to ${table.capacity}`);
  }
  const phone = text(input.phone, 20);
  if (!/^\+?[\d\s-]{9,20}$/.test(phone)) throw fail("Enter a phone number the club can call");
  const guestName = text(input.guestName, 80);
  if (guestName.length < 2) throw fail("Enter the name for the reservation");

  if (table.price > 0 && !payable(club.paymentMethods).length) {
    throw fail("This club cannot take payments yet", 409);
  }

  await expireHolds(new Date(now));
  if ((await ReservationModel.countDocuments({ user: userId, status: "pending" })) >= MAX_UNPAID) {
    throw fail("Pay for or cancel your other reservations first", 429);
  }
  if (table.price === 0 && (await ReservationModel.countDocuments({ user: userId, amount: 0, status: "confirmed", night: { $gte: tonight(now) } })) >= MAX_FREE) {
    throw fail(`You can hold ${MAX_FREE} free tables at a time`, 429);
  }
  if (await ReservationModel.exists({ user: userId, club: club._id, night: input.night, status: { $in: HOLDING } })) {
    throw fail("You already have a reservation at this club that night", 409);
  }

  const reservationNo = `TBL-${nanoid(10)}`;
  const free = table.price === 0;
  try {
    return await ReservationModel.create({
      reservationNo,
      club: club._id,
      table: table._id,
      tableName: table.name,
      user: userId,
      guestName,
      phone,
      night: input.night,
      partySize,
      arrivalBy: /^\d{2}:\d{2}$/.test(input.arrivalBy) ? input.arrivalBy : undefined,
      amount: table.price,
      status: free ? "confirmed" : "pending",
      holdExpiresAt: free ? undefined : new Date(now + club.holdMinutes * 60 * 1000),
      qrCode: free ? await withQr(reservationNo) : undefined,
    });
  } catch (error) {
    // The unique index decides when two people go for one table at once.
    if (error.code === 11000) {
      throw fail(error.keyPattern?.user ? "You already have a reservation at this club that night" : "Someone just took that table", 409);
    }
    throw error;
  }
}

async function readReceipt(receiptInput, bankHint, methods, { verify, verifyCbe }) {
  const bank = bankHint === "cbe" || cbeLink(receiptInput) ? "CBE" : "Telebirr";
  const receiptUrl = bank === "CBE" ? cleanCbeReference(receiptInput) : cleanReceiptUrl(receiptInput);
  if (!receiptUrl) throw fail("Paste the link from your payment receipt");
  const accounts = methods.filter((m) => m.provider === bank);
  const names = accounts.map((m) => m.receiverName).filter(Boolean);
  if (!names.length) throw fail(`The club has no ${bank} account set up`);

  const looked = bank === "CBE"
    ? await verifyCbe(receiptUrl, { accountNumber: accounts[0].accountNumber })
    : await verify(receiptUrl);
  if (!looked || looked.error || !looked.receipt) throw fail(looked?.error || "We could not read this receipt");
  const receipt = looked.receipt;
  if (receipt.transactionStatus !== "Completed") throw fail("This payment is not completed");
  if (!nameMatchesAny(receipt.creditedPartyName, names) || (bank === "CBE" && !receiverAccountMatches(receipt.receiverAccount, methods))) {
    throw fail("This payment was not sent to this club");
  }
  if (!receipt.receiptNo) throw fail("The receipt has no number");
  return { bank, receipt, receiptUrl, referenceId: bank === "CBE" ? `CBE-${receipt.receiptNo}` : receipt.receiptNo };
}

export async function payReservation(
  userId,
  reservationId,
  { receiptUrl: receiptInput, bank: bankHint } = {},
  { verify = verifyReceipt, verifyCbe = verifyCbeReceipt, now = Date.now() } = {},
) {
  await expireHolds(new Date(now));
  const reservation = mongoose.isValidObjectId(reservationId)
    ? await ReservationModel.findOne({ _id: reservationId, user: userId })
    : null;
  if (!reservation) throw fail("Reservation not found", 404);
  // Money sent just before the hold ran out still counts, if the table is free.
  if (!["pending", "expired"].includes(reservation.status) || reservation.night < tonight(now)) {
    throw fail("This reservation does not need a payment", 409);
  }
  // Someone who may already have paid can finish even if the club has since
  // stopped taking new bookings.
  const club = await ClubModel.findById(reservation.club).lean();
  if (!club) throw fail("This club is no longer on Paysso. Contact us with your receipt.", 404);
  const found = await readReceipt(receiptInput, bankHint, club.paymentMethods ?? [], { verify, verifyCbe });
  const limits = await getLimits();
  if (!amountPaidMatches(found.receipt.settledAmount, reservation.amount, limits.overpayBirr)) {
    throw fail(`The receipt shows ${found.receipt.settledAmount}, but the table costs ${reservation.amount} Birr`);
  }
  const paidAt = receiptTimestamp(found.receipt);
  if (paidAt && paidAt.getTime() < reservation.createdAt.getTime() - limits.paymentBeforeOrderHours * HOUR) {
    throw fail("This payment was made before this reservation");
  }
  if (await isReceiptUsed(found.referenceId)) throw fail("This receipt has already been used", 409);

  const taken = "Someone else booked this table after your hold ran out. Contact the club with your receipt.";
  let paid;
  try {
    paid = await ReservationModel.findOneAndUpdate(
      { _id: reservation._id, status: { $in: ["pending", "expired"] } },
      {
        status: "confirmed",
        referenceId: found.referenceId,
        receiptUrl: found.receiptUrl,
        paidTo: resolveReceiver(found.receipt.creditedPartyName, club.paymentMethods, found.bank) ?? undefined,
        paidAt: new Date(now),
        $unset: { holdExpiresAt: 1 },
        qrCode: await withQr(reservation.reservationNo),
      },
      { new: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw fail(error.keyPattern?.referenceId ? "This receipt has already been used" : taken, 409);
  }
  if (!paid) throw fail("This reservation changed while we checked. Open it again.", 409);
  // A ticket may have claimed the same receipt while this one was being saved.
  if (await isReceiptUsed(found.referenceId, { exceptId: paid._id })) {
    await ReservationModel.updateOne({ _id: paid._id }, { status: "cancelled", $unset: { referenceId: 1, qrCode: 1 } });
    throw fail("This receipt has already been used", 409);
  }
  return paid;
}

// A paid table is between the guest and the club, so only an unpaid hold is
// cancelled here.
export async function cancelHold(userId, reservationId) {
  const cancelled = mongoose.isValidObjectId(reservationId)
    ? await ReservationModel.findOneAndUpdate({ _id: reservationId, user: userId, status: "pending" }, { status: "cancelled" }, { new: true })
    : null;
  if (!cancelled) throw fail("Only an unpaid reservation can be cancelled", 409);
  return cancelled;
}

export async function checkInGuest(club, code, now = Date.now()) {
  const reservation = await ReservationModel.findOne({ reservationNo: text(code, 40), club: club._id });
  if (!reservation) throw fail("No reservation with this code at your club", 404);
  if (reservation.status === "checked_in") throw fail("This reservation was already used", 409);
  if (reservation.status !== "confirmed") throw fail(`This reservation is ${reservation.status === "pending" ? "not paid" : reservation.status}`, 409);
  const night = tonight(now);
  if (reservation.night < night) throw fail("This reservation's night has passed", 409);
  if (reservation.night > night) throw fail(`This reservation is for ${reservation.night}`, 409);
  const used = await ReservationModel.findOneAndUpdate(
    { _id: reservation._id, status: "confirmed" },
    { status: "checked_in", checkedInAt: new Date(now) },
    { new: true },
  );
  if (!used) throw fail("This reservation was already used", 409);
  return used;
}
