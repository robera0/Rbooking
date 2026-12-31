// What a gate staff member may see and do: only the events they were given.
import mongoose from "mongoose";
import AppError from "../errors/AppError.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { ScanLog } from "../models/scanLog.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { eventIsCancelled, gateProblem } from "../utils/eventAccess.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { getLimits } from "./platformLimits.service.js";

const FIELDS = "name dates status deletedAt adminId links.venues.name";
const RECENT = 15;

/** Gate staff need the name on the ticket, never an email address standing in for it. */
export const holderName = (name) => (String(name ?? "").includes("@") ? "" : (name ?? ""));

const sellable = (event, now) => !eventIsCancelled(event) && !eventHasEnded(event, now);

const summary = (event, { tiers, organizers, graceHours, now }) => ({
  id: String(event._id),
  name: event.name,
  venue: event.links?.venues?.name ?? "",
  organizer: organizers.get(String(event.adminId)) ?? "",
  startsAt: event.dates?.start?.dateTime ?? event.dates?.start?.localDate ?? null,
  dateTbd: event.dates?.dateTbd === true,
  // Why nobody can be let in any more; empty while the gate is open.
  closed: gateProblem(event, now, graceHours),
  tiers: sellable(event, now)
    ? tiers
        .filter((tier) => String(tier.eventId) === String(event._id))
        .map(({ _id, name, price, availableQuantity }) => ({ id: String(_id), name, price, available: availableQuantity }))
    : [],
});

/** The events of this account that are published, the ones still open first. */
export async function usherEvents(usher, now = Date.now()) {
  const events = await Event.find({ _id: { $in: usher.eventIds }, status: { $ne: "draft" }, deletedAt: null })
    .select(FIELDS)
    .lean();
  const [tiers, profiles, limits] = await Promise.all([
    TicketModel.find({ eventId: { $in: events.map((e) => e._id) }, isActive: { $ne: false }, price: { $gt: 0 } })
      .select("eventId name price availableQuantity")
      .lean(),
    AdminProfile.find({ _id: { $in: events.map((e) => e.adminId) } }).select("organizationName").lean(),
    getLimits(),
  ]);
  const organizers = new Map(profiles.map((p) => [String(p._id), p.organizationName]));
  return events
    .map((event) => summary(event, { tiers, organizers, graceHours: limits.gateGraceHours, now }))
    .sort((a, b) => Boolean(a.closed) - Boolean(b.closed) || new Date(a.startsAt ?? 0) - new Date(b.startsAt ?? 0));
}

/** The event, when this account was given it; otherwise the same answer as a missing one. */
export async function usherEvent(usher, eventId) {
  const given = mongoose.isValidObjectId(eventId) && usher.eventIds.some((id) => String(id) === String(eventId));
  const event = given ? await Event.findOne({ _id: eventId, status: { $ne: "draft" }, deletedAt: null }).select(FIELDS).lean() : null;
  if (!event) throw new AppError("You do not have access to this event. Please ask Paysso.", 403);
  return event;
}

/** People expected and already inside, and this person's latest scans. */
export async function gateProgress(usher, event) {
  const tierIds = await TicketModel.find({ eventId: event._id }).distinct("_id");
  const [counts, scans] = await Promise.all([
    UserTicketModel.aggregate([
      { $match: { ticketId: { $in: tierIds }, status: "paid", isVerified: true } },
      {
        $group: {
          _id: null,
          sold: { $sum: "$quantity" },
          inside: {
            $sum: {
              $cond: [{ $eq: ["$checked.checkedIn", true] }, "$quantity", { $size: { $ifNull: ["$seatCheckIns", []] } }],
            },
          },
        },
      },
    ]),
    ScanLog.find({ scannerId: usher._id, eventId: event._id })
      .sort({ createdAt: -1 })
      .limit(RECENT)
      .select("orderNo buyerName tierName result reason createdAt")
      .lean(),
  ]);
  return {
    sold: counts[0]?.sold ?? 0,
    inside: counts[0]?.inside ?? 0,
    scans: scans.map(({ _id, orderNo, buyerName, tierName, result, reason, createdAt }) => ({
      id: String(_id), orderNo, buyerName: holderName(buyerName), tierName, result, reason, at: createdAt,
    })),
  };
}
