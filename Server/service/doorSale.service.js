import { isReceiptUsed } from "./receiptUsage.service.js";
import { organizerRate } from "./money.service.js";
import mongoose from "mongoose";
import { nanoid } from "nanoid";
import QRCode from "qrcode";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import Transaction from "../models/transaction.model.js";
import { cleanReceiptUrl } from "../utils/receiptUrl.js";
import { receiptUrlFromTelebirrQr } from "../utils/telebirrQr.js";
import { parseAmount } from "../utils/amount.js";
import { adminOwnsEvent } from "../utils/adminOwnership.js";
import {
  nameMatchesAny,
  receiverAccountMatches,
  resolveReceiver,
} from "./receiver.service.js";
import verifyCbeReceipt from "./verifyCbe.service.js";
import { cbeLink } from "../utils/cbeReceipt.js";
import { eventIsCancelled } from "../utils/eventAccess.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { paidIntoSwitchedOff } from "./paymentAccounts.service.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import verifyReceipt from "./verifyRecipt.service.js";
import { getLimits } from "./platformLimits.service.js";

// A receipt older than this is refused (set to one day on purpose: people
// may pay the night before to skip the queue).
export const DOOR_RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const DOOR_MAX_TICKETS = 20;
const ADDIS_OFFSET_HOURS = 3;

export class DoorSaleError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const TIME_KEYS = [
  "paymentDate",
  "transactionDate",
  "paymentTime",
  "transactionTime",
  "dateTime",
  "paidAt",
  "date",
  "createdAt",
];

/** Reads a receipt time as a Date, or null. Times without a zone are Addis time. */
export function parseReceiptTime(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const date = new Date(value < 1e12 ? value * 1000 : value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();

  // 30-11-2026 14:32:11  or  30/11/2026 14:32
  const dmy = text.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/,
  );
  if (dmy) {
    const [d, m, y, h, min] = dmy.slice(1, 6).map(Number);
    const sec = Number(dmy[6] ?? 0);
    return new Date(Date.UTC(y, m - 1, d, h - ADDIS_OFFSET_HOURS, min, sec));
  }
  // 2026-11-30 14:32:11 (no zone) or full ISO with Z / offset
  const iso = text.match(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/);
  if (iso) {
    const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(text);
    const date = new Date(hasZone ? text : `${text.replace(" ", "T")}+03:00`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

/** The time the receipt says the payment happened, or null if not readable. */
export function receiptTimestamp(receipt) {
  for (const key of TIME_KEYS) {
    const found = parseReceiptTime(receipt?.[key]);
    if (found) return found;
  }
  return null;
}

/** "recent" | "old" | "unknown" (time not on the receipt). Future times count as recent. */
export function receiptAge(receipt, now = Date.now(), maxHours = DOOR_RECEIPT_MAX_AGE_MS / 3_600_000) {
  const at = receiptTimestamp(receipt);
  if (!at) return "unknown";
  return now - at.getTime() > maxHours * 3_600_000 ? "old" : "recent";
}

/** How many tickets a payment buys, or null if it is not a whole number of tickets. */
export function ticketsForAmount(amount, price, maxTickets = DOOR_MAX_TICKETS) {
  const paid = parseAmount(amount);
  if (!(paid > 0) || !(price > 0)) return null;
  const cents = Math.round(paid * 100);
  const each = Math.round(price * 100);
  if (cents % each !== 0) return null;
  const quantity = cents / each;
  return quantity >= 1 && quantity <= maxTickets ? quantity : null;
}

async function organizerProfileFor(event) {
  return (
    (await AdminProfile.findById(event.adminId)) ||
    (await AdminProfile.findOne({ userId: event.adminId }))
  );
}

/**
 * Published events with the tiers that can be sold at the door: the
 * organizer's own, or every organizer's for the super admin.
 */
export async function doorSaleOptions(staffUserId, { allEvents = false } = {}) {
  const filter = { deletedAt: null, status: "published" };
  if (!allEvents) {
    const profile = await AdminProfile.findOne({ userId: staffUserId })
      .select("_id")
      .lean();
    filter.adminId = {
      $in: [String(staffUserId), profile ? String(profile._id) : null]
        .filter(Boolean)
        .map((id) => new mongoose.Types.ObjectId(id)),
    };
  }
  const events = await Event.find(filter)
    .select("name dates adminId")
    .sort({ "dates.start.dateTime": -1 })
    .limit(200)
    .lean()
    .then((found) =>
      found.filter((e) => !eventHasEnded(e)).slice(0, allEvents ? 100 : 30),
    );
  // The super admin needs to tell apart events from different organizers.
  const organizers = allEvents
    ? await AdminProfile.find({ _id: { $in: events.map((e) => e.adminId) } })
        .select("organizationName")
        .lean()
    : [];
  const organizerName = new Map(
    organizers.map((o) => [String(o._id), o.organizationName]),
  );
  const tiers = await TicketModel.find({
    eventId: { $in: events.map((e) => e._id) },
    isActive: { $ne: false },
    price: { $gt: 0 },
  })
    .select("eventId name price availableQuantity")
    .lean();
  return events
    .map((event) => ({
      _id: event._id,
      name: event.name,
      ...(allEvents && { organizer: organizerName.get(String(event.adminId)) ?? null }),
      startsAt: event.dates?.start?.dateTime ?? null,
      tiers: tiers
        .filter((t) => String(t.eventId) === String(event._id))
        .map((t) => ({
          _id: t._id,
          name: t.name,
          price: t.price,
          available: t.availableQuantity,
        })),
    }))
    .filter((event) => event.tiers.length > 0);
}

/**
 * Sells tickets at the gate against a Telebirr receipt and checks them in.
 * `verify` is injectable so tests do not call the real receipt service.
 */
export async function sellAtDoor(
  // `onlyEventId`: gate staff, who may sell for this one event and nothing else.
  { staffUserId, ticketId, receiptInput, allEvents = false, onlyEventId = null },
  { verify = verifyReceipt, verifyCbe = verifyCbeReceipt, now = Date.now() } = {},
) {
  // The QR on a receipt carries only the receipt number; a pasted link works too.
  const cbeUrl = cbeLink(receiptInput);
  const bank = cbeUrl ? "CBE" : "Telebirr";
  const receiptUrl =
    cbeUrl ??
    receiptUrlFromTelebirrQr(receiptInput) ??
    cleanReceiptUrl(receiptInput);
  if (!receiptUrl) {
    throw new DoorSaleError(
      400,
      "INVALID_LINK",
      "Could not read that. Scan the QR on the receipt, or paste the receipt link.",
    );
  }
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new DoorSaleError(400, "NO_TICKET", "Choose a ticket type first.");
  }

  const tier = await TicketModel.findById(ticketId).lean();
  if (!tier || tier.isActive === false || !(tier.price > 0)) {
    throw new DoorSaleError(404, "TICKET_NOT_FOUND", "That ticket type is not on sale.");
  }
  if (onlyEventId && String(tier.eventId) !== String(onlyEventId)) {
    throw new DoorSaleError(403, "NOT_YOUR_EVENT", "That ticket type is for a different event.");
  }
  const event = await Event.findById(tier.eventId).lean();
  // The super admin may sell for any organizer's event. The payment must
  // still have gone to that organizer's own Telebirr number.
  const allowed =
    event && !event.deletedAt && (allEvents || onlyEventId || (await adminOwnsEvent(staffUserId, event)));
  if (!allowed) {
    throw new DoorSaleError(403, "NOT_YOUR_EVENT", "This event belongs to another organizer.");
  }
  if (eventIsCancelled(event)) {
    throw new DoorSaleError(400, "EVENT_CANCELLED", "This event was cancelled.");
  }
  if (eventHasEnded(event, now)) {
    throw new DoorSaleError(400, "EVENT_ENDED", "This event has already ended.");
  }
  const profile = await organizerProfileFor(event);
  const receiverNames = (profile?.paymentMethods || [])
    .filter((pm) => pm.provider === bank && pm.receiverName)
    .map((pm) => pm.receiverName);
  if (receiverNames.length === 0) {
    throw new DoorSaleError(400, "NO_ACCOUNT", `No ${bank} account is set up for this organizer.`);
  }

  const looked =
    bank === "CBE"
      ? await verifyCbe(receiptUrl, {
          accountNumber: profile.paymentMethods.find((pm) => pm.provider === "CBE")
            ?.accountNumber,
        })
      : await verify(receiptUrl);
  if (!looked || looked.error || !looked.receipt) {
    throw new DoorSaleError(
      400,
      "RECEIPT_LOOKUP_FAILED",
      looked?.error || "Could not read this receipt. Try scanning again.",
    );
  }
  const receipt = looked.receipt;
  if (receipt.transactionStatus !== "Completed") {
    throw new DoorSaleError(400, "NOT_COMPLETED", "This payment is not completed.");
  }
  if (!nameMatchesAny(receipt.creditedPartyName, receiverNames)) {
    throw new DoorSaleError(400, "WRONG_RECEIVER", "This payment was not sent to this organizer.");
  }
  if (!receipt.receiptNo) {
    throw new DoorSaleError(400, "NO_RECEIPT_NUMBER", "The receipt has no number.");
  }

  if (
    bank === "CBE" &&
    !receiverAccountMatches(receipt.receiverAccount, profile.paymentMethods)
  ) {
    throw new DoorSaleError(400, "WRONG_RECEIVER", "This payment was not sent to this organizer.");
  }
  const referenceId = bank === "CBE" ? `CBE-${receipt.receiptNo}` : receipt.receiptNo;

  const limits = await getLimits();
  const age = receiptAge(receipt, now, limits.doorReceiptHours);
  if (age === "old") {
    throw new DoorSaleError(400, "RECEIPT_TOO_OLD", "This payment is more than a day old.");
  }

  const quantity = ticketsForAmount(receipt.settledAmount, tier.price, limits.doorMaxTickets);
  if (!quantity) {
    throw new DoorSaleError(
      400,
      "AMOUNT_MISMATCH",
      `Paid ${receipt.settledAmount}, but ${tier.name} costs ${tier.price} each. The amount must be a whole number of tickets.`,
    );
  }

  if (await isReceiptUsed(referenceId)) {
    throw new DoorSaleError(400, "RECEIPT_ALREADY_USED", "This receipt has already been used.");
  }

  const reserved = await TicketModel.findOneAndUpdate(
    { _id: ticketId, availableQuantity: { $gte: quantity }, isActive: { $ne: false } },
    { $inc: { availableQuantity: -quantity } },
    { new: true },
  );
  if (!reserved) {
    throw new DoorSaleError(400, "SOLD_OUT", `Not enough ${tier.name} tickets left for ${quantity}.`);
  }

  const payer =
    String(receipt.payerName ?? receipt.debitPartyName ?? receipt.senderName ?? "")
      .trim()
      .slice(0, 80) || null;

  try {
    const orderNo = `ORD-${nanoid(10)}`;
    const userTicketId = new mongoose.Types.ObjectId();
    const qrCode = await QRCode.toDataURL(
      JSON.stringify({ userTicketId, token: orderNo }),
      { width: 600, margin: 2, color: { dark: "#000000", light: "#ffffff" } },
    );
    // Gate staff are not users of the website, so the order goes under the organizer.
    const heldBy = onlyEventId ? profile.userId : staffUserId;
    const paidTo = resolveReceiver(receipt.creditedPartyName, profile.paymentMethods, bank);
    const sale = await UserTicketModel.create({
      _id: userTicketId,
      userId: heldBy,
      ticketId,
      ticketType: tier.name,
      quantity,
      orderNo,
      isVerified: true,
      totalAmount: tier.price * quantity,
      status: "paid",
      qrCode,
      receiptUrl,
      referenceId,
      ...(paidTo ? { paidTo } : {}),
      channel: "door",
      commissionRate: await organizerRate(event.adminId),
      ...(payer && { payerName: payer }),
      soldBy: staffUserId,
      checked: { checkedIn: true, checkedInAt: new Date(now), checkedInBy: staffUserId },
    });
    await Transaction.create({
      user: heldBy,
      event: tier.eventId,
      ticket: sale._id,
      isVerified: true,
    });
    return {
      orderNo,
      quantity,
      total: tier.price * quantity,
      ticketName: tier.name,
      eventName: event.name,
      receiptNo: receipt.receiptNo,
      payer,
      paidAt: receiptTimestamp(receipt),
      timeKnown: age !== "unknown",
      // Still accepted (the number may be on a poster), but staff are told.
      accountOff: paidIntoSwitchedOff(
        receipt.creditedPartyName,
        profile.paymentMethods,
        bank,
      ),
    };
  } catch (error) {
    // Give the seats back when the sale could not be saved (also covers two
    // scans of one receipt racing: the unique receipt number lets one win).
    await TicketModel.updateOne({ _id: ticketId }, { $inc: { availableQuantity: quantity } });
    if (error?.code === 11000) {
      throw new DoorSaleError(400, "RECEIPT_ALREADY_USED", "This receipt has already been used.");
    }
    throw error;
  }
}
