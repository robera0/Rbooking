// An organizer made in Telegram signed up with nothing but a name and a phone,
// so Paysso approves them before they can take buyers' money. Website and
// imported organizers are unaffected, and so is the super admin.
import mongoose from "mongoose";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { UserModel } from "../models/user.model.js";
import { isPlaceholderEmail } from "./telegramAccount.service.js";

export const APPROVAL_NEEDED = "APPROVAL_NEEDED";
export const APPROVAL_REQUIRED_MESSAGE =
  "Paid tickets need Paysso’s approval. We have asked for it and will send you a message here. Your event is unchanged.";

export const isMadeInTelegram = (email) => String(email ?? "").startsWith("tg-org-") && isPlaceholderEmail(email);

/** Anything a buyer can buy from: the same reading as utils/eventAccess.js. */
export const isOnSaleStatus = (status) => status !== "draft" && status !== "cancelled";

const isOn = (tier) => tier?.isActive !== false && tier?.isActive !== "false";
const isPaid = (tier) => isOn(tier) && Number(tier.price) > 0;
const nameKey = (name) => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Tickets as a request sends them, under either set of field names. */
export const tiersFrom = (list) =>
  list.map((p) => ({ ticketId: p?.ticketId, name: p?.type ?? p?.name, price: p?.min ?? p?.price, isActive: p?.isActive }));

export const hasPaid = (tiers) => tiers.some(isPaid);

/** True when a ticket would cost money that is not already on sale as paid. */
export function newlyPaid(after, stored) {
  const paidBefore = stored.filter(isPaid);
  return after
    .filter(isPaid)
    .some((tier) =>
      !paidBefore.some((before) =>
        tier.ticketId ? String(before._id) === String(tier.ticketId) : nameKey(before.name) === nameKey(tier.name),
      ),
    );
}

// Older events store the user id itself instead of a profile id.
const profileOf = async (adminId) => {
  if (!mongoose.isValidObjectId(adminId)) return null;
  return (await AdminProfile.findById(adminId).lean()) ?? AdminProfile.findOne({ userId: adminId }).lean();
};

/** The event owner's profile when they may not sell paid tickets yet, else null. */
export async function unapprovedOwner(req, adminId) {
  // The super admin, also while working for an organizer.
  if (req.user?.role === "super_admin" || req.actor) return null;
  const profile = await profileOf(adminId);
  if (!profile || profile.isVerified) return null;
  const user = await UserModel.findById(profile.userId).select("email").lean();
  return isMadeInTelegram(user?.email) ? profile : null;
}

/** For buyers: true while the event's organizer may not take money. */
export async function paidSalesBlocked(eventId) {
  const event = await Event.findById(eventId).select("adminId").lean();
  return Boolean(event && (await unapprovedOwner({}, event.adminId)));
}

/** Asked once; the date stays that of the first request until it is answered. */
export async function requestApproval(profileId, eventId) {
  await AdminProfile.updateOne(
    { _id: profileId, approvalRequestedAt: null, isVerified: { $ne: true } },
    { $set: { approvalRequestedAt: new Date(), rejectionReason: "" } },
  );
  await AdminProfile.updateOne({ _id: profileId }, { $set: { approvalEventId: eventId } });
}

/** What the mini app shows: not_needed, none, waiting, approved or refused. */
export function approvalOf(profile, madeInTelegram) {
  const answer = (state) => ({
    state,
    reason: state === "refused" ? profile.rejectionReason : "",
    eventId: state === "waiting" && profile.approvalEventId ? String(profile.approvalEventId) : "",
  });
  if (!madeInTelegram || !profile) return answer("not_needed");
  if (profile.isVerified) return answer("approved");
  if (profile.approvalRequestedAt) return answer("waiting");
  return answer(profile.rejectionReason ? "refused" : "none");
}
