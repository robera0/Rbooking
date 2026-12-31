import { ReservationModel } from "../models/reservation.model.js";
import { paidSalesBlocked } from "../service/paidSaleApproval.service.js";
import catchAsync from "../errors/catchAsync.js";
import mongoose from "mongoose";
import redisClient, {
  clearTicketCache,
  clearTicketInfoCache,
  safeGet,
  safeRedis,
  REDIS_PREFIX,
} from "../config/redis.js";
import TicketService from "../service/ticket.service.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import Transaction from "../models/transaction.model.js";
import { nanoid } from "nanoid";
import {
  freeTicketsHeld,
  remainingFreeAllowance,
} from "../service/freeTickets.service.js";
import { cleanReceiptUrl } from "../utils/receiptUrl.js";
import verifyReceipt from "../service/verifyRecipt.service.js";
import verifyCbeReceipt from "../service/verifyCbe.service.js";
import { cbeLink, cleanCbeReference } from "../utils/cbeReceipt.js";
import { notificationModel } from "../models/notification.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { adminOwnsEvent } from "../utils/adminOwnership.js";
import QRCode from "qrcode";
import { amountPaidMatches } from "../utils/amount.js";
import { logVerificationFailure } from "../service/verificationLog.service.js";
import EventService from "../service/event.service.js";
import {
  checkInInvitation,
  InvitationError,
} from "../service/invitation.service.js";
import {
  getExpectedReceiver,
  nameMatchesAny,
  wrongReceiverMessage,
  receiverAccountMatches,
  resolveReceiver,
} from "../service/receiver.service.js";
import { recordAudit } from "../service/audit.service.js";
import { AddonOrder } from "../models/addonOrder.model.js";
import { resolveReferral } from "../service/referral.service.js";
import { ticketScanDetails } from "../service/scanDetails.service.js";
import { formIsOn, readAnswers } from "../utils/registrationForm.js";
import {
  releaseSeats,
  reserveSeats,
  seatChange,
} from "../service/orderSeats.service.js";
import { organizerProblem } from "../service/organizerStatus.service.js";
import { eventIsCancelled, gateProblem, salesProblem } from "../utils/eventAccess.js";
import { receiptTimestamp } from "../service/doorSale.service.js";
import { organizerRate } from "../service/money.service.js";
import { getLimits } from "../service/platformLimits.service.js";
import { orderPaid } from "../service/telegramNotify.service.js";
import {
  checkInSeat,
  parseSeatToken,
  seatQrs,
} from "../service/ticketSeats.service.js";

export const purchaseTicket = async (req, res) => {
  if (!req.user) return res.status(401).json({ message: "Unauthorized" });

  const userId = req.user.id;
  const { ticketId } = req.params;
  const { quantity, phone, referralCode, attendees } = req.body;
  if (!ticketId) return res.status(400).json({ message: "Ticket ID required" });
  if (!Number.isInteger(quantity) || quantity <= 0)
    return res.status(400).json({ message: "Invalid quantity" });

  // Seats taken but not yet belonging to a saved order.
  let heldSeats = 0;
  let userTicketId = null;

  try {
    const limits = await getLimits();
    const tier = await TicketModel.findById(ticketId)
      .select("price eventId")
      .lean();
    if (tier) {
      const event = await Event.findById(tier.eventId).select("status dates deletedAt adminId").lean();
      const problem = salesProblem(event) || (await organizerProblem(event));
      if (problem) return res.status(409).json({ message: problem });
    }
    if (tier && tier.price > 0) {
      // The final check: whatever a save let through, or an approval taken back
      // later, an unapproved Telegram organizer never takes a buyer's money.
      if (await paidSalesBlocked(tier.eventId)) {
        return res.status(409).json({ message: "Paid tickets for this event are not on sale right now" });
      }
      const tierIds = await TicketModel.find({ eventId: tier.eventId }).distinct("_id");
      const waiting = await UserTicketModel.countDocuments({
        userId,
        ticketId: { $in: tierIds },
        status: "pending",
        expiresAt: { $gt: new Date() },
      });
      if (waiting >= limits.pendingOrdersPerEvent) {
        return res.status(429).json({ message: "You already have unpaid orders for this event. Pay for one of them or wait for it to expire." });
      }
    }
    // Free tickets are capped per person so one account cannot take them all.
    if (tier && tier.price === 0) {
      const allowed = await remainingFreeAllowance(userId, tier.eventId);
      if (quantity > allowed) {
        return res.status(400).json({
          message:
            allowed === 0
              ? `You already have the maximum of ${limits.freeTicketsPerEvent} free tickets for this event`
              : `You can get ${allowed} more free ticket${allowed === 1 ? "" : "s"} for this event`,
        });
      }
    }

    // Events with a form need one set of answers per ticket. Checked before
    // any seat is taken.
    let answered;
    const formEvent = tier?.eventId
      ? await Event.findById(tier.eventId).select("registrationForm").lean()
      : null;
    if (formIsOn(formEvent?.registrationForm)) {
      const result = readAnswers(formEvent.registrationForm, attendees, quantity);
      if (result.error) {
        return res.status(400).json({
          message: result.error,
          person: result.person,
          fieldId: result.fieldId,
        });
      }
      answered = result.attendees;
    }

    const ticket = await TicketModel.findOneAndUpdate(
      {
        _id: ticketId,
        availableQuantity: { $gte: quantity },
        isActive: { $ne: false },
      },
      { $inc: { availableQuantity: -quantity } },
      { new: true },
    );

    if (!ticket) {
      // Either the ticket doesn't exist or there aren't enough seats
      const exists = await TicketModel.exists({ _id: ticketId });
      if (!exists) return res.status(404).json({ message: "Ticket not found" });
      return res.status(400).json({ message: "Not enough tickets available" });
    }
    heldSeats = quantity;

    const orderNo = `ORD-${nanoid(10)}`;
    const totalAmount = ticket.price * quantity;
    if (res.locals) res.locals.activityRef = `${orderNo} · ${totalAmount} Birr`;
    const isFree = totalAmount === 0;

    userTicketId = new mongoose.Types.ObjectId();
    const qrPayload = JSON.stringify({
      userTicketId: userTicketId,
      token: orderNo,
    });

    const qrCode = await QRCode.toDataURL(qrPayload, {
      width: 600,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    // A code that is wrong or stale never blocks the purchase: the order just
    // is not attributed to anyone.
    const referral = referralCode
      ? await resolveReferral(referralCode, ticket.eventId)
      : null;

    const userTicket = await UserTicketModel.create({
      _id: userTicketId,
      userId,
      ticketId,
      ticketType: ticket.name,
      quantity,
      orderNo,
      isVerified: isFree ? true : false,
      totalAmount,
      qrCode,
      phone: phone || "",
      status: isFree ? "paid" : "pending",
      expiresAt: new Date(Date.now() + limits.holdMinutes * 60 * 1000),
      ...(answered && { attendees: answered }),
      ...(referral && {
        referral: {
          referralId: referral._id,
          code: referral.code,
          name: referral.name,
        },
      }),
    });

    heldSeats = 0;

    // Two simultaneous requests can both pass the check above; undo the
    // later one if the person ended up over the limit.
    if (isFree) {
      const held = await freeTicketsHeld(userId, ticket.eventId);
      if (held > limits.freeTicketsPerEvent) {
        await UserTicketModel.deleteOne({ _id: userTicket._id });
        await TicketModel.updateOne(
          { _id: ticketId },
          { $inc: { availableQuantity: quantity } },
        );
        return res.status(400).json({
          message: `You already have the maximum of ${limits.freeTicketsPerEvent} free tickets for this event`,
        });
      }
    }

    await clearTicketCache(userId);

    // Notify Admin of purchase
    try {
      const ticketDetails =
        await TicketModel.findById(ticketId).populate("eventId");
      if (
        ticketDetails &&
        ticketDetails.eventId &&
        ticketDetails.eventId.adminId
      ) {
        let adminProfile = await AdminProfile.findById(
          ticketDetails.eventId.adminId,
        );
        if (!adminProfile) {
          adminProfile = await AdminProfile.findOne({
            userId: ticketDetails.eventId.adminId,
          });
        }

        if (adminProfile && adminProfile.userId) {
          // Check Admin Settings
          const { AdminSettingsModel } =
            await import("../models/adminSettings.model.js");
          const adminSettings = await AdminSettingsModel.findOne({
            adminId: adminProfile.userId,
          });

          if (
            !adminSettings ||
            adminSettings.notifications?.adminAlerts?.newTicketPurchase !==
              false
          ) {
            await notificationModel.findOneAndUpdate(
              { userId: adminProfile.userId },
              {
                $push: {
                  notifications: {
                    $each: [
                      {
                        title: "New Ticket Purchase",
                        type: "payment",
                        message: `A new order (${orderNo}) has been placed for ${quantity} tickets for the event "${ticketDetails.eventId.name}".`,
                      },
                    ],
                    $position: 0,
                  },
                },
              },
              { upsert: true, new: true, runValidators: true },
            );
          }
        }
      }
    } catch (notifErr) {
      console.error("Error sending admin purchase notification:", notifErr);
    }

    if (isFree) await orderPaid(userTicket._id);

    res.status(201).json({ success: true, userTicket });
  } catch (error) {
    console.error("purchaseTicket error:", error);
    if (heldSeats) {
      try {
        // The order may have been saved even though saving reported an error.
        // Remove it first, or the expiry sweep would return its seats again.
        if (userTicketId) await UserTicketModel.deleteOne({ _id: userTicketId });
        await TicketModel.updateOne(
          { _id: ticketId },
          { $inc: { availableQuantity: heldSeats } },
        );
      } catch (e) {
        console.error("Could not return seats:", ticketId, heldSeats, e.message);
      }
    }
    res.status(500).json({
      success: false,
      message: "Could not create your order. Please try again.",
    });
  }
};

export const getTickets = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const cacheKey = `${REDIS_PREFIX}user:ticket:list:${userId}`;

    const cachedRaw = await safeGet(cacheKey);
    if (cachedRaw) {
      await safeRedis(() => redisClient.expire(cacheKey, 3600));
      return res.status(200).json({
        success: true,
        events: JSON.parse(cachedRaw),
        source: "cache",
      });
    }

    const tickets = await TicketService.find(userId);

    if (tickets && tickets.length > 0) {
      await safeRedis(() => {
        const pipeline = redisClient.pipeline();
        pipeline.set(cacheKey, JSON.stringify(tickets));
        pipeline.expire(cacheKey, 3600);
        return pipeline.exec();
      });
    }

    res.status(200).json({ success: true, events: tickets });
  } catch (error) {
    console.error("ticket read failed:", error);
    res.status(500).json({ message: "Could not load your tickets. Please try again." });
  }
};

// A ticket carries its entry QR, so only its buyer (or a super admin) may
// read it. "Not found" either way, so ids cannot be probed.
const canReadTicket = (ticket, user) =>
  user?.role === "super_admin" ||
  String(ticket?.userId?._id ?? ticket?.userId) === String(user?.id);

export const getTicketsInfo = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const cacheKey = `${REDIS_PREFIX}user:ticket:info:${ticketId}`;

    const cachedRaw = await safeGet(cacheKey);
    if (cachedRaw) {
      const cachedTicket = JSON.parse(cachedRaw);
      // Cached before qrCode existed/was backfilled - don't serve it stale.
      if (cachedTicket.qrCode) {
        if (!canReadTicket(cachedTicket, req.user)) {
          return res.status(404).json({ message: "Ticket not found" });
        }
        await safeRedis(() => redisClient.expire(cacheKey, 3600));
        return res.status(200).json({
          success: true,
          ticket: cachedTicket,
          source: "cache",
        });
      }
    }

    let ticket = await TicketService.findById(ticketId);
    if (!ticket || !canReadTicket(ticket, req.user)) {
      return res.status(404).json({ message: "Ticket not found" });
    }

    // Backfill: tickets purchased before qrCode was added to the schema
    // never got one persisted, so generate it now.
    if (!ticket.qrCode) {
      const qrPayload = JSON.stringify({
        userTicketId: ticket._id,
        token: ticket.orderNo,
      });
      const qrCode = await QRCode.toDataURL(qrPayload, {
        width: 600,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      });
      await UserTicketModel.updateOne({ _id: ticket._id }, { qrCode });
      ticket = ticket.toObject ? ticket.toObject() : ticket;
      ticket.qrCode = qrCode;
    }

    await safeRedis(() =>
      redisClient.setex(cacheKey, 3600, JSON.stringify(ticket)),
    );

    res.status(200).json({ success: true, ticket });
  } catch (error) {
    console.error("ticket read failed:", error);
    res.status(500).json({ message: "Could not load your tickets. Please try again." });
  }
};

// One QR per person, for the buyer of an order with more than one ticket.
export const getTicketSeats = catchAsync(async (req, res) => {
  const { ticketId } = req.params;
  const order = mongoose.isValidObjectId(ticketId)
    ? await UserTicketModel.findById(ticketId)
    : null;
  if (!order || String(order.userId) !== String(req.user.id)) {
    return res.status(404).json({ success: false, message: "Ticket not found" });
  }
  if (order.status !== "paid" || !order.isVerified || order.quantity < 2) {
    return res.json({ success: true, seats: [] });
  }
  return res.json({ success: true, seats: await seatQrs(order) });
});

// The organizer's list of form answers for one of their events.
export const getFormResponses = catchAsync(async (req, res) => {
  const { eventId } = req.params;
  const event = mongoose.isValidObjectId(eventId)
    ? await Event.findById(eventId).select("name adminId registrationForm").lean()
    : null;
  if (!event || !(await adminOwnsEvent(req.user.id, event))) {
    return res.status(404).json({ success: false, message: "Event not found" });
  }
  const tiers = await TicketModel.find({ eventId }).select("name").lean();
  const tierName = new Map(tiers.map((t) => [String(t._id), t.name]));
  // Unpaid orders are listed (as not paid) until they expire.
  const orders = await UserTicketModel.find({
    ticketId: { $in: tiers.map((t) => t._id) },
    "attendees.0": { $exists: true },
    $or: [
      { status: "paid" },
      { status: "pending", expiresAt: { $gt: new Date() } },
    ],
  })
    .sort({ purchasedAt: -1 })
    .limit(5000)
    .select("orderNo ticketId status phone purchasedAt attendees")
    .lean();

  res.json({
    success: true,
    event: { _id: event._id, name: event.name, fields: event.registrationForm?.fields ?? [] },
    responses: orders.flatMap((order) =>
      order.attendees.map((attendee, index) => ({
        orderNo: order.orderNo,
        person: index + 1,
        of: order.attendees.length,
        ticket: tierName.get(String(order.ticketId)) ?? "Ticket",
        paid: order.status === "paid",
        phone: order.phone || "",
        date: order.purchasedAt,
        answers: attendee.answers,
      })),
    ),
  });
});

export const updateTicketStatus = async (req, res) => {
  try {
    const { ticketId } = req.params;
    const { status } = req.body;

    const validStatus = ["pending", "paid", "cancelled", "refunded"];
    if (!validStatus.includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid status" });
    }
    if (!mongoose.Types.ObjectId.isValid(ticketId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order id" });
    }

    const userTicket = await UserTicketModel.findById(ticketId)
      .populate({ path: "ticketId", select: "eventId" })
      .lean();
    if (!userTicket) {
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });
    }

    // An organizer may only change orders for their own events, and only a
    // super admin may issue a refund.
    if (req.user.role !== "super_admin") {
      const event = userTicket.ticketId?.eventId
        ? await Event.findById(userTicket.ticketId.eventId).lean()
        : null;
      const owns = event ? await adminOwnsEvent(req.user.id, event) : false;
      if (!owns) {
        return res.status(403).json({
          success: false,
          message: "You do not have access to this order",
        });
      }
      if (status === "refunded") {
        return res.status(403).json({
          success: false,
          message: "Only a super admin can refund an order",
        });
      }
    }

    const update = { status };
    if (status === "paid") update.isVerified = true;
    if (status === "refunded") {
      update.refundedAt = new Date();
      update.refundedBy = req.user.id;
      update.refundAmount = userTicket.totalAmount;
    }

    // Cancelling or refunding puts the seats back on sale; bringing an order
    // back has to find seats again.
    const change = seatChange(userTicket, status);
    const tierId = userTicket.ticketId?._id;
    const quantity = Number(userTicket.quantity) || 0;
    if (change === "reserve" && !(await reserveSeats(tierId, quantity))) {
      return res.status(409).json({
        success: false,
        message: "There are not enough tickets left to restore this order",
      });
    }

    // Matching the old status means two requests cannot move seats twice.
    const ticket = await UserTicketModel.findOneAndUpdate(
      { _id: ticketId, status: userTicket.status },
      { $set: update },
      { new: true },
    );
    if (!ticket) {
      if (change === "reserve") await releaseSeats(tierId, quantity);
      return res
        .status(409)
        .json({ success: false, message: "This order just changed, try again" });
    }
    if (change === "release") await releaseSeats(tierId, quantity);
    if (status === "paid") await orderPaid(ticket._id);

    await Promise.all([
      clearTicketCache(ticket.userId),
      safeRedis(() =>
        redisClient.del(`${REDIS_PREFIX}user:ticket:info:${ticketId}`),
      ),
    ]);

    await recordAudit({
      req,
      action: "order.status",
      entityType: "order",
      entityId: ticketId,
      message: `Order ${userTicket.orderNo} marked ${status}`,
      metadata: { before: userTicket.status, after: status },
    });

    res.status(200).json({ success: true, ticket });
  } catch (error) {
    res.status(500).json({ success: false, message: "We could not check this payment. Please try again in a moment." });
  }
};

/**
 * POST /api/auth/ticket/:userTicketId/verify
 * User submits their orderNo code to verify and confirm their ticket.
 * - Validates ownership + code match
 * - Updates status to "paid"
 * - Creates a Transaction record with isVerified: true
 */
export const verifyTicket = async (req, res) => {
  const { userTicketId } = req.params;
  const rawReceiptUrl = req.body.receiptUrl;
  // Buyers often paste the link with a trailing "." or spaces; clean it
  // before it reaches Odit.
  // A CBE link says what it is; otherwise the buyer tells us the bank.
  const bank =
    req.body.bank === "cbe" || cbeLink(rawReceiptUrl) ? "CBE" : "Telebirr";
  const receiptUrl =
    bank === "CBE"
      ? cleanCbeReference(rawReceiptUrl)
      : cleanReceiptUrl(rawReceiptUrl);

  const userId = req.user.id;

  let loggedTicket = null;
  const fail = async (status, reason, message, details) => {
    await logVerificationFailure({
      userId,
      userTicketId,
      receiptUrl: rawReceiptUrl,
      userTicket: loggedTicket,
      status,
      reason,
      message,
      details,
    });
    return res.status(status).json({ message });
  };

  if (!receiptUrl) {
    if (typeof rawReceiptUrl !== "string" || !rawReceiptUrl.trim())
      return fail(400, "MISSING_RECEIPT_URL", "Receipt link is required");
    return fail(
      400,
      "INVALID_LINK",
      bank === "CBE"
        ? "That doesn't look like a CBE receipt. Paste the link from your CBE receipt."
        : "That doesn't look like a receipt link. Paste the link from your Telebirr payment message.",
    );
  }

  try {
    // Fetch the UserTicket and populate ticket tier (to get eventId)

    const userTicket = await UserTicketModel.findById(userTicketId).populate({
      path: "ticketId",
      select: "eventId name price",
    });

    if (!userTicket) return fail(404, "TICKET_NOT_FOUND", "Ticket not found");
    loggedTicket = userTicket;

    if (userTicket.userId.toString() !== userId)
      return fail(403, "NOT_TICKET_OWNER", "Unauthorized");

    if (userTicket.status === "paid")
      return fail(
        400,
        "ALREADY_VERIFIED",
        "This ticket has already been verified",
      );

    if (userTicket.status === "cancelled")
      return fail(400, "TICKET_CANCELLED", "This ticket was cancelled");

    if (userTicket.status === "refunded")
      return fail(400, "TICKET_REFUNDED", "This order was refunded");

    // The seats were released when it expired, so it can no longer be paid.
    if (userTicket.status === "expired")
      return fail(
        400,
        "TICKET_EXPIRED",
        "This order expired. Please book the ticket again.",
      );

    const expected = await getExpectedReceiver(userTicket, bank);
    if (expected.message) {
      return fail(
        expected.status,
        "RECEIVER_ACCOUNT_UNAVAILABLE",
        expected.message,
      );
    }
    const { eventInfo, adminProfile } = expected;
    if (eventIsCancelled(eventInfo) || eventInfo?.deletedAt) {
      return fail(409, "EVENT_CANCELLED", "This event was cancelled. Do not pay; if you already did, contact the organizer.");
    }
    const EXPECTED_RECEIVERS = expected.receiverNames;

    // verification

    const TOTAL_AMOUNT = userTicket.totalAmount;

    const isValid =
      bank === "CBE"
        ? await verifyCbeReceipt(receiptUrl, {
            accountNumber: adminProfile.paymentMethods.find(
              (pm) => pm.provider === "CBE",
            )?.accountNumber,
          })
        : await verifyReceipt(receiptUrl);

    if (!isValid || isValid.error || !isValid.receipt) {
      return fail(
        400,
        "RECEIPT_LOOKUP_FAILED",
        isValid?.error || "Receipt verification failed or invalid URL",
        { providerResponse: isValid?.error ?? null },
      );
    }

    const receipt = isValid.receipt;

    if (receipt.transactionStatus !== "Completed") {
      return fail(
        400,
        "TRANSACTION_NOT_COMPLETED",
        "Transaction is not completed",
        { transactionStatus: receipt.transactionStatus },
      );
    }
    if (!nameMatchesAny(receipt.creditedPartyName, EXPECTED_RECEIVERS)) {
      return fail(
        400,
        "RECEIVER_NAME_MISMATCH",
        wrongReceiverMessage(receipt.creditedPartyName, EXPECTED_RECEIVERS),
        {
          expectedReceiver: EXPECTED_RECEIVERS.join(", "),
          receiptReceiver: receipt.creditedPartyName,
        },
      );
    }

    if (
      bank === "CBE" &&
      !receiverAccountMatches(receipt.receiverAccount, adminProfile.paymentMethods)
    ) {
      return fail(
        400,
        "RECEIVER_ACCOUNT_MISMATCH",
        "This payment was not sent to the organizer's CBE account",
      );
    }

    if (!amountPaidMatches(receipt.settledAmount, TOTAL_AMOUNT, (await getLimits()).overpayBirr)) {
      return fail(
        400,
        "AMOUNT_MISMATCH",
        `Invalid amount. Expected ${TOTAL_AMOUNT}, but receipt shows ${receipt.settledAmount}`,
        { expectedAmount: TOTAL_AMOUNT, receiptAmount: receipt.settledAmount },
      );
    }

    // An old payment must not pay for a new order.
    const paidAt = receiptTimestamp(receipt);
    const orderedAt = userTicket.createdAt ?? userTicket.purchasedAt;
    const early = (await getLimits()).paymentBeforeOrderHours * 3_600_000;
    if (paidAt && orderedAt && paidAt.getTime() < new Date(orderedAt).getTime() - early) {
      return fail(400, "RECEIPT_TOO_OLD", "This payment was made before this order. Contact the organizer if you believe it is right.");
    }

    if (!receipt.receiptNo) {
      return fail(
        400,
        "RECEIPT_NUMBER_MISSING",
        "Receipt number is missing from receipt data",
      );
    }

    // Each bank numbers its own receipts, so CBE ones are kept apart.
    const referenceId =
      bank === "CBE" ? `CBE-${receipt.receiptNo}` : receipt.receiptNo;
    const existingTicket = await UserTicketModel.findOne({ referenceId });

    if (existingTicket) {
      return fail(
        400,
        "RECEIPT_ALREADY_USED",
        "This receipt has already been used.",
        {
          receiptNo: receipt.receiptNo,
          usedByUserTicketId: existingTicket._id.toString(),
        },
      );
    }

    // A receipt that paid for a club table cannot also pay for a ticket.
    if (await ReservationModel.exists({ referenceId })) {
      return fail(400, "RECEIPT_ALREADY_USED", "This receipt has already been used.", {
        receiptNo: receipt.receiptNo,
        usedBy: "club_reservation",
      });
    }

    // A receipt that paid for event add-ons cannot also pay for a ticket.
    if (await AddonOrder.exists({ referenceId })) {
      return fail(
        400,
        "RECEIPT_ALREADY_USED",
        "This receipt has already been used.",
        { receiptNo: receipt.receiptNo, usedBy: "addon_order" },
      );
    }

    if (res.locals) res.locals.activityRef = `${userTicket.orderNo} · ${userTicket.totalAmount} Birr`;

    // Mark ticket as paid, remembering which Telebirr number got the money.
    const paidTo = resolveReceiver(
      receipt.creditedPartyName,
      adminProfile.paymentMethods,
      bank,
    );
    // Only an order still holding its seats may become paid. The check can take
    // long enough for the hold to run out, so then the seats are taken again.
    let holding = "pending";
    const latest = await UserTicketModel.findById(userTicketId).select("status quantity ticketId").lean();
    if (latest?.status === "expired") {
      if (!(await reserveSeats(latest.ticketId?._id ?? latest.ticketId, latest.quantity))) {
        return fail(409, "SOLD_OUT_AFTER_EXPIRY", "The payment window ran out and the tickets sold out. Contact the organizer with your receipt.");
      }
      holding = "expired";
    }
    const updatedTicket = await UserTicketModel.findOneAndUpdate(
      { _id: userTicketId, status: holding },
      {
        status: "paid",
        isVerified: true,
        receiptUrl,
        referenceId,
        // Kept on the order, so changing the rate later leaves past sales alone.
        commissionRate: await organizerRate(eventInfo?.adminId),
        ...(paidTo ? { paidTo } : {}),
      },
      { new: true },
    ).populate({
      path: "ticketId",
      populate: {
        path: "eventId",
        model: "Event",
        select: "name type locale dates pictures",
      },
    });

    if (!updatedTicket) {
      if (holding === "expired") await releaseSeats(latest.ticketId?._id ?? latest.ticketId, latest.quantity);
      return fail(409, "ORDER_CHANGED", "This order changed while the payment was checked. Please try again.");
    }

    // Create the verified Transaction record
    await Transaction.create({
      user: userId,
      event: userTicket.ticketId.eventId,
      ticket: userTicketId,
      isVerified: true,
      receiptNo: receipt.receiptNo,
    });

    await clearTicketCache(userId);
    await clearTicketInfoCache(userTicketId);
    await orderPaid(updatedTicket._id);

    // Notify Admin of verification
    try {
      const eventInfo = await Event.findById(userTicket.ticketId.eventId);
      if (eventInfo && eventInfo.adminId) {
        let adminProfile = await AdminProfile.findById(eventInfo.adminId);
        if (!adminProfile) {
          adminProfile = await AdminProfile.findOne({
            userId: eventInfo.adminId,
          });
        }

        if (adminProfile && adminProfile.userId) {
          await notificationModel.findOneAndUpdate(
            { userId: adminProfile.userId },
            {
              $push: {
                notifications: {
                  $each: [
                    {
                      title: "Ticket Verified",
                      type: "payment",
                      message: `Order ${userTicket.orderNo} for the event "${eventInfo.name}" has been verified and marked as paid.`,
                    },
                  ],
                  $position: 0,
                },
              },
            },
            { upsert: true, new: true, runValidators: true },
          );
        }
      }
    } catch (notifErr) {
      console.error("Error sending admin verification notification:", notifErr);
    }

    res.status(200).json({
      success: true,
      message: "Ticket verified successfully!",
      userTicket: updatedTicket,
    });
  } catch (error) {
    // The unique index on referenceId is what makes receipt reuse atomic:
    // two concurrent verifications can both pass the findOne check above,
    // but only one update can win.
    if (error.code === 11000) {
      return fail(
        400,
        "RECEIPT_ALREADY_USED",
        "This receipt has already been used.",
        {
          race: true,
        },
      );
    }
    await logVerificationFailure({
      userId,
      userTicketId,
      receiptUrl: rawReceiptUrl,
      userTicket: loggedTicket,
      status: 500,
      reason: "SERVER_ERROR",
      message: error.message,
    });
    console.error("verifyTicket error:", error.message);
    console.error(error);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
};

export const scanTicket = catchAsync(async (req, res, next) => {
  const { userTicketId, token } = req.body;
  const scannerUserId = req.user.id;

  // Text only: an object here would become part of the database search.
  if (!userTicketId || typeof token !== "string" || !token) {
    return res.status(400).json({
      success: false,
      message: "Invalid QR payload format.",
    });
  }
  if (req.user.role !== "admin") {
    return res
      .status(403)
      .json({ message: "Forbidden: Gate staff access required." });
  }
  // orderNo alone is unique and fully identifies the ticket - matching on
  // it is sufficient. (userTicketId from the QR payload is still required
  // above for basic format validation, but isn't used as a match filter:
  // tickets bought before a past bug fix have a QR-embedded userTicketId
  // that never matched the ticket's real _id, so requiring it here would
  // permanently lock those out of check-in.)
  // An organizer may only check in tickets for their own events. Looked up
  // first so a ticket for someone else's event is never marked as used.
  // A seat QR admits one person from an order; the order QR admits the rest.
  const seatScan = parseSeatToken(token);
  const scanned = await UserTicketModel.findOne({
    orderNo: seatScan?.orderNo ?? token,
  })
    .select("ticketId")
    .populate({ path: "ticketId", select: "eventId" })
    .lean();
  if (scanned?.ticketId?.eventId) {
    const scannedEvent = await Event.findById(scanned.ticketId.eventId)
      .select("adminId status dates deletedAt")
      .lean();
    if (!scannedEvent || !(await adminOwnsEvent(scannerUserId, scannedEvent))) {
      return res.status(403).json({
        success: false,
        message: "This ticket is for another organizer's event",
      });
    }
    const closed = gateProblem(scannedEvent, Date.now(), (await getLimits()).gateGraceHours);
    if (closed) return res.status(409).json({ success: false, message: closed });
  }

  if (seatScan) {
    const { result, order } = await checkInSeat(seatScan, scannerUserId);
    if (result === "not_found") {
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });
    }
    if (result === "used") {
      return res.status(409).json({
        success: false,
        message: "Ticket already scanned",
        scan: await ticketScanDetails(order, 1),
      });
    }
    if (result !== "ok") {
      return res.status(403).json({
        success: false,
        message: `Ticket cannot be checked in (status: ${order.status}, verified: ${order.isVerified})`,
      });
    }
    const seatDetails = await ticketScanDetails(order, 1);
    await order.populate({ path: "ticketId", select: "name" });
    return res.status(200).json({
      success: true,
      scan: seatDetails,
      message: `Admit 1 person (${order.seatCheckIns.length} of ${order.quantity} in)`,
      userTicket: { ...order.toObject(), quantity: 1 },
    });
  }

  // The very ticket whose owner was checked above, never a second search.
  const userTicket = scanned && await UserTicketModel.findOneAndUpdate(
    {
      _id: scanned._id,
      status: "paid",
      isVerified: true,
      "checked.checkedIn": false,
    },
    {
      $set: {
        "checked.checkedIn": true,
        "checked.checkedInAt": new Date(),
        "checked.checkedInBy": scannerUserId,
      },
    },
    { new: true },
  );

  // 2) Invitation
  try {
    const result = await checkInInvitation(token, scannerUserId);
    if (result?.status === "ok") {
      const { invitation } = result;
      return res.status(200).json({
        success: true,
        type: "invitation",
        message: "Valid invitation",
        invitation: {
          guestName: invitation.guestName,
          email: invitation.email,
          phone: invitation.phone,
          checkedInAt: invitation.checkedInAt,
          eventName: result.eventName,
        },
      });
    }
    if (result?.status === "used") {
      return res.status(409).json({
        success: false,
        message: "Invitation already used",
        guestName: result.invitation.guestName,
        scannedAt: result.invitation.checkedInAt,
      });
    }
    if (result?.status === "invalid") {
      return res
        .status(403)
        .json({ success: false, message: "Invitation is not valid" });
    }
  } catch (error) {
    if (error instanceof InvitationError) {
      return res
        .status(error.status)
        .json({ success: false, message: "Something went wrong. Please try again." });
    }
    throw error;
  }
  // populate ticket details (name) for UI display
  if (userTicket) {
    await userTicket.populate({ path: "ticketId", select: "name" });
  }

  if (!userTicket) {
    const existing = await UserTicketModel.findOne({ orderNo: token }).populate(
      { path: "ticketId", select: "name" },
    );

    if (!existing) {
      return res
        .status(404)
        .json({ success: false, message: "Ticket not found" });
    }
    if (existing.checked?.checkedIn) {
      return res.status(409).json({
        success: false,
        message: "Ticket already scanned",
        scan: await ticketScanDetails(existing),
        scannedAt: existing.checked.checkedInAt,
        scannedBy: existing.checked.checkedInBy,
      });
    }
    return res.status(403).json({
      success: false,
      message: `Ticket cannot be checked in (status: ${existing.status}, verified: ${existing.isVerified})`,
    });
  }
  // Some of the group may already be inside on their own seat QRs.
  const admit = userTicket.quantity - (userTicket.seatCheckIns?.length ?? 0);
  const scan = await ticketScanDetails(userTicket, admit);
  // The usual answer is unchanged; only a partly-entered group says more.
  if (admit === userTicket.quantity) {
    return res
      .status(200)
      .json({ success: true, message: "Checked in", userTicket, scan });
  }
  return res.status(200).json({
    success: true,
    message: `Admit ${admit} only (the others are already in)`,
    scan,
    userTicket: { ...userTicket.toObject(), quantity: admit },
  });
});
