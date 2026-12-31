// Turns "order paid", "cancelled" and so on into queued messages. None of
// these ever throws: a message must not make a purchase fail.
import { UserTicketModel } from "../models/userTicket.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { Event } from "../models/events.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { queueMessage } from "./telegramOutbox.service.js";
import { telegramConfig } from "../utils/telegramConfig.js";
import { eventIsCancelled } from "../utils/eventAccess.js";
import { eventStart } from "../utils/eventStart.js";
import { logEvent } from "../utils/logger.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const safely = async (what, work) => {
  if (!telegramConfig().enabled) return;
  try {
    await work();
  } catch (error) {
    logEvent("error", "telegram.notify", { what, reason: error.message });
  }
};

const details = (event) => ({
  eventId: String(event._id),
  eventName: event.name,
  start: event.dates?.dateTbd ? null : (eventStart(event)?.toISOString() ?? null),
});

const buyersOf = (userIds) => TelegramAccount.find({ userId: { $in: userIds } }).select("telegramId userId").lean();

const queueFor = (accounts, kind, key, payload) =>
  Promise.all(
    accounts.map(({ telegramId }) => queueMessage({ telegramId, kind, dedupeKey: `${kind}:${key}:${telegramId}`, payload })),
  );

async function organizerAccounts(event) {
  // Older events store the user id itself instead of a profile id.
  const profile = await AdminProfile.findById(event.adminId).select("userId").lean();
  const owner = profile?.userId ?? event.adminId;
  // Still told while they are using another organizer account. One document per
  // person, so matching both ways sends once.
  return TelegramAccount.find({ $or: [{ organizerUserId: owner }, { ownOrganizerId: owner }], notifySales: true })
    .select("telegramId")
    .lean();
}

export const orderPaid = (orderId) =>
  safely("orderPaid", async () => {
    const order = await UserTicketModel.findById(orderId).select("userId ticketId quantity totalAmount status channel").lean();
    // A door sale is recorded under the person at the gate, not the buyer.
    if (!order || order.status !== "paid" || order.channel === "door") return;
    const tier = await TicketModel.findById(order.ticketId).select("name eventId").lean();
    const event = tier && (await Event.findById(tier.eventId).select("name dates adminId").lean());
    if (!event) return;
    const payload = { ...details(event), quantity: order.quantity, amount: order.totalAmount, tierName: tier.name };
    await queueFor(await buyersOf([order.userId]), "confirmed", String(order._id), payload);
    await queueFor(await organizerAccounts(event), "sold", String(order._id), payload);
  });

export const eventCancelled = (event, userIds) =>
  safely("eventCancelled", async () => {
    await queueFor(await buyersOf(userIds), "cancelled", String(event._id), details(event));
  });

async function holdersOf(eventId, extra = {}) {
  const tierIds = await TicketModel.find({ eventId }).distinct("_id");
  return UserTicketModel.find({ ticketId: { $in: tierIds }, status: "paid", channel: { $ne: "door" }, ...extra }).distinct("userId");
}

export const eventPostponed = (event) =>
  safely("eventPostponed", async () => {
    const stamp = new Date(event.updatedAt ?? Date.now()).getTime();
    await queueFor(await buyersOf(await holdersOf(event._id)), "postponed", `${event._id}:${stamp}`, details(event));
  });

// Events that start within a day. Some older ones only store the local day.
const startingSoon = (now) => {
  const until = new Date(now.getTime() + 2 * DAY_MS);
  return Event.find({
    status: "published",
    deletedAt: null,
    "dates.dateTbd": { $ne: true },
    $or: [
      { "dates.start.dateTime": { $gt: now, $lte: until } },
      { "dates.start.dateTime": null, "dates.start.localDate": { $in: [now, until, new Date(now.getTime() + DAY_MS)].map((d) => d.toISOString().slice(0, 10)) } },
    ],
  })
    .select("name dates status")
    .lean();
};

export const queueReminders = (now = new Date()) =>
  safely("queueReminders", async () => {
    for (const event of await startingSoon(now)) {
      const start = eventStart(event);
      const wait = start ? start.getTime() - now.getTime() : -1;
      if (wait <= 0 || wait > DAY_MS || eventIsCancelled(event)) continue;
      // Whoever bought inside the last day has only just had their confirmation.
      const holders = await holdersOf(event._id, { purchasedAt: { $lt: new Date(start.getTime() - DAY_MS) } });
      await queueFor(await buyersOf(holders), "reminder", `${event._id}:${start.getTime()}`, details(event));
    }
  });

/** Paysso's answer to an organizer made in Telegram, whichever account they use now. */
export const organizerDecided = (userId, { profileId, verified, reason }) =>
  safely("organizerDecided", async () => {
    const account = await TelegramAccount.findOne({ ownOrganizerId: userId }).select("telegramId").lean();
    if (!account) return;
    await queueFor([account], verified ? "approved" : "refused", `${profileId}:${Date.now()}`, { reason });
  });
