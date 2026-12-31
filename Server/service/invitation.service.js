import { gateProblem } from "../utils/eventAccess.js";
import mongoose from "mongoose";
import { Event } from "../models/events.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Invitation } from "../models/invitation.model.js";
import { adminOwnsEvent } from "../utils/adminOwnership.js";
import { getLimits } from "./platformLimits.service.js";
import {
  InvitationDesignError,
  normalizeInvitationDesign,
} from "../utils/invitationDesign.js";

export class InvitationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "InvitationError";
    this.status = status;
    this.code = code;
  }
}

const MAX_NAME_LENGTH = 80;

// One name per pass. A page that sends `guestNames` gets exactly those names;
// an older page that only sends `guestName` gets that one name on every pass.
function resolveGuestNames(input, guestName, quantity) {
  if (input.guestNames === undefined) {
    if (!guestName) {
      throw new InvitationError(400, "NAME_REQUIRED", "Guest name is required");
    }
    return Array.from({ length: quantity }, () => guestName);
  }

  const names = Array.isArray(input.guestNames)
    ? input.guestNames.map((name) => String(name ?? "").trim())
    : null;
  if (
    !names ||
    names.length !== quantity ||
    names.some((name) => !name || name.length > MAX_NAME_LENGTH)
  ) {
    throw new InvitationError(
      400,
      "INVALID_GUEST_NAMES",
      `Send one guest name per invitation, each up to ${MAX_NAME_LENGTH} characters`,
    );
  }
  return names;
}

// Creates one single-use pass per guest. Only the organizer who owns the
// event can do this, or the super admin (`allEvents`) for any event, even one
// whose organizer has invitations switched off.
export async function createGuestInvitations(
  eventId,
  userId,
  input = {},
  { allEvents = false } = {},
) {
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    throw new InvitationError(400, "INVALID_EVENT", "Invalid event id");
  }

  const guestName = String(input.guestName || "").trim();
  const email = String(input.email || "")
    .trim()
    .toLowerCase();
  const phone = String(input.phone || "").replace(/[\s-]/g, "");
  const { invitationMax } = await getLimits();
  const quantity = Number(input.quantity ?? 1);

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new InvitationError(400, "INVALID_EMAIL", "Enter a valid email");
  }
  if (phone && !/^\+?\d{7,15}$/.test(phone)) {
    throw new InvitationError(
      400,
      "INVALID_PHONE",
      "Enter a valid phone number",
    );
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > invitationMax) {
    throw new InvitationError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be between 1 and ${invitationMax}`,
    );
  }

  const guestNames = resolveGuestNames(input, guestName, quantity);

  const event = await Event.findById(eventId)
    .select("name adminId invitation deletedAt")
    .lean();
  if (!event || event.deletedAt)
    throw new InvitationError(404, "EVENT_NOT_FOUND", "Event not found");

  // The pass belongs to the event's organizer, also when the super admin
  // makes it, so the organizer's own records include it.
  const adminProfile = allEvents
    ? ((await AdminProfile.findById(event.adminId).select("_id").lean()) ??
      (await AdminProfile.findOne({ userId: event.adminId }).select("_id").lean()))
    : await AdminProfile.findOne({ userId }).select("_id").lean();
  if (!adminProfile) {
    throw new InvitationError(403, "ADMIN_REQUIRED", "Admin profile not found");
  }
  if (!allEvents && !(await adminOwnsEvent(userId, event))) {
    throw new InvitationError(
      403,
      "NOT_YOUR_EVENT",
      "You can only manage invitations for your own events",
    );
  }
  if (!allEvents && !event.invitation?.enabled) {
    throw new InvitationError(
      400,
      "INVITATIONS_DISABLED",
      "Invitations are not enabled for this event",
    );
  }

  const orderId = new mongoose.Types.ObjectId();
  const invitations = await Invitation.insertMany(
    guestNames.map((name) => ({
      eventId: event._id,
      adminId: adminProfile._id,
      orderId,
      guestName: name,
      email: email || undefined,
      phone: phone || undefined,
    })),
  );

  return {
    invitations,
    orderId,
    eventName: event.name,
    eventId: event._id,
  };
}

const assertEventAccess = async (eventId, userId, select) => {
  if (!mongoose.Types.ObjectId.isValid(eventId)) {
    throw new InvitationError(400, "INVALID_EVENT", "Invalid event id");
  }
  const event = await Event.findById(eventId).select(select).lean();
  if (!event || event.deletedAt) {
    throw new InvitationError(404, "EVENT_NOT_FOUND", "Event not found");
  }
  const adminProfile = await AdminProfile.findOne({ userId })
    .select("_id")
    .lean();
  if (!adminProfile) {
    throw new InvitationError(403, "ADMIN_REQUIRED", "Admin profile not found");
  }
  if (!(await adminOwnsEvent(userId, event))) {
    throw new InvitationError(
      403,
      "NOT_YOUR_EVENT",
      "You can only manage invitations for your own events",
    );
  }
  return event;
};

// Returns the design saved on this event, or null when it still uses the
// built-in defaults. Only the organizer who owns the event can read it.
export async function getInvitationDesign(eventId, userId) {
  const event = await assertEventAccess(
    eventId,
    userId,
    "name adminId invitation.design deletedAt",
  );
  const saved = event.invitation?.design;
  return {
    eventName: event.name,
    design: saved || null,
  };
}

// Saves (or replaces) this event's invitation design. The server only keeps
// the known design fields; the uploaded background URL is stored in the design.
export async function saveInvitationDesign(
  eventId,
  userId,
  input,
  { uploadedImageUrl } = {},
) {
  const event = await assertEventAccess(eventId, userId, "adminId deletedAt invitation.design");
  if (input?.background?.type === "image" && !uploadedImageUrl &&
      (!input.background.url || input.background.url !== event.invitation?.design?.background?.url)) {
    throw new InvitationError(400, "INVALID_DESIGN", "Upload a new background or keep this event’s saved image");
  }

  let design;
  try {
    design = normalizeInvitationDesign(input, { uploadedImageUrl });
  } catch (error) {
    if (error instanceof InvitationDesignError) {
      throw new InvitationError(400, error.code, error.message);
    }
    throw error;
  }

  const saved = await Event.findOneAndUpdate(
    { _id: eventId, adminId: event.adminId, deletedAt: null },
    { $set: { "invitation.design": design } },
    { new: true, runValidators: true },
  )
    .select("name invitation.design")
    .lean();

  if (!saved) {
    throw new InvitationError(404, "EVENT_NOT_FOUND", "Event not found");
  }

  return {
    eventName: saved.name,
    design: saved.invitation.design,
  };
}

// Called with every gate scan token. Returns null when the token is not an
// invitation, throws 403 when it belongs to another organizer's event (without
// consuming or counting it), otherwise { status: "ok" | "used" | "invalid" }.
// `allEvents` is for the super admin, who acts as gate staff for any event.
// `eventId` limits the scan to one event and is checked before anything is
// written.
export async function checkInInvitation(
  token,
  scannerUserId,
  { allEvents = false, eventId = null } = {},
) {
  if (typeof token !== "string" || !token) return null;

  const existing = await Invitation.findOne({ ticketId: token }).lean();
  if (!existing) return null;

  const event = await Event.findById(existing.eventId)
    .select("name adminId status dates deletedAt")
    .lean();
  if (eventId && String(existing.eventId) !== String(eventId)) {
    throw new InvitationError(
      403,
      "WRONG_EVENT",
      "Invitation is for a different event",
    );
  }
  if (!event || (!allEvents && !(await adminOwnsEvent(scannerUserId, event)))) {
    throw new InvitationError(
      403,
      "NOT_YOUR_EVENT",
      "This invitation is for another organizer's event",
    );
  }

  const closed = gateProblem(event, Date.now(), (await getLimits()).gateGraceHours);
  if (closed) throw new InvitationError(409, "EVENT_CLOSED", closed);

  // Atomic: of any number of simultaneous scans only one gets the document.
  const checkedIn = await Invitation.findOneAndUpdate(
    { _id: existing._id, isVerified: true, isChecked: { $ne: true } },
    {
      $set: { isChecked: true, checkedInAt: new Date() },
      $inc: { scanCount: 1 },
      $currentDate: { lastScannedAt: true },
    },
    { new: true },
  ).lean();
  if (checkedIn)
    return { status: "ok", invitation: checkedIn, eventName: event.name };

  // Rejected scan: count it so reuse attempts are visible.
  const current = await Invitation.findOneAndUpdate(
    { _id: existing._id },
    { $inc: { scanCount: 1 }, $currentDate: { lastScannedAt: true } },
    { new: true },
  ).lean();
  return {
    status: current.isChecked ? "used" : "invalid",
    invitation: current,
    eventName: event.name,
  };
}
