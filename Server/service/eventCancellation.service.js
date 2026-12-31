// What must happen when an event is cancelled: unpaid holds are released and
// everyone holding a ticket is told.
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { UserModel } from "../models/user.model.js";
import { notificationModel } from "../models/notification.model.js";
import { releaseSeats } from "./orderSeats.service.js";
import { eventCancelled } from "./telegramNotify.service.js";
import { sendEmail } from "../utils/sendEmail.js";
import { logEvent } from "../utils/logger.js";

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function releasePending(tierIds) {
  const pending = await UserTicketModel.find({ ticketId: { $in: tierIds }, status: "pending" }).select("_id").lean();
  for (const { _id } of pending) {
    const order = await UserTicketModel.findOneAndUpdate({ _id, status: "pending" }, { $set: { status: "cancelled" } }).lean();
    if (order) await releaseSeats(order.ticketId, order.quantity);
  }
}

// Sent one at a time after the organizer has had their answer.
async function emailHolders(userIds, eventName) {
  // A deleted account has no address to write to.
  const users = await UserModel.find({ _id: { $in: userIds }, deletedAt: null }).select("email").lean();
  for (const { email } of users) {
    try {
      await sendEmail({
        to: email,
        subject: `Cancelled: ${eventName}`,
        html: `<p><b>${escapeHtml(eventName)}</b> was cancelled, so your ticket can no longer be used.</p><p>Please contact the organizer about a refund.</p>`,
      });
    } catch (error) {
      logEvent("error", "email.cancellation", { eventName, reason: error.message });
    }
  }
}

export async function cancelEventSales(event) {
  const tierIds = await TicketModel.find({ eventId: event._id }).distinct("_id");
  const holders = await UserTicketModel.find({ ticketId: { $in: tierIds }, status: { $in: ["paid", "pending"] } }).distinct("userId");
  await releasePending(tierIds);
  if (holders.length) {
    const notification = {
      title: `Cancelled: ${event.name}`,
      message: `${event.name} was cancelled. Contact the organizer about a refund.`,
      type: "event",
    };
    await notificationModel.bulkWrite(
      holders.map((userId) => ({
        updateOne: { filter: { userId }, update: { $push: { notifications: { $each: [notification], $position: 0 } } }, upsert: true },
      })),
    );
    await eventCancelled(event, holders);
    emailHolders(holders, event.name).catch((error) => logEvent("error", "email.cancellation", { reason: error.message }));
  }
  logEvent("info", "event.cancelled", { eventId: String(event._id), name: event.name, holders: holders.length });
  return holders.length;
}
