// The public page of one organizer: their name and the events anyone can see.
import mongoose from "mongoose";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { eventStart } from "../utils/eventStart.js";

const EVENTS_MAX = 60;
const CARD_FIELDS = "name type pictures dates links.venues status";

const startOf = (event, unknown) => eventStart(event)?.getTime() ?? unknown;

async function withTickets(events) {
  const tickets = await TicketModel.find({ eventId: { $in: events.map((e) => e._id) }, isActive: { $ne: false } })
    .select("eventId name price availableQuantity isActive")
    .lean();
  return events.map((event) => ({ ...event, tickets: tickets.filter((t) => String(t.eventId) === String(event._id)) }));
}

/** Null when there is no such organizer, or nothing of theirs is public. */
export async function publicOrganizer(id, now = Date.now()) {
  if (!mongoose.isValidObjectId(id)) return null;
  const profile = await AdminProfile.findById(id).select("userId organizationName avatarUrl companyLogo followers").lean();
  if (!profile) return null;
  // Older events hold the user's id in place of the profile's.
  const owners = [profile._id, profile.userId].filter(Boolean);
  const found = await Event.find({ adminId: { $in: owners }, status: "published", deletedAt: null })
    .select(CARD_FIELDS)
    .sort({ "dates.start.dateTime": -1 })
    .limit(EVENTS_MAX)
    .lean();
  if (found.length === 0) return null;
  const events = await withTickets(found);
  return {
    _id: String(profile._id),
    organizationName: profile.organizationName || "Organizer",
    avatarUrl: profile.avatarUrl || profile.companyLogo || null,
    followersCount: profile.followers?.length ?? 0,
    upcoming: events.filter((e) => !eventHasEnded(e, now)).sort((a, b) => startOf(a, Infinity) - startOf(b, Infinity)),
    past: events.filter((e) => eventHasEnded(e, now)),
  };
}
