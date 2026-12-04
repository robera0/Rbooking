// The on/off switch on a payment account means "buyers can pay into this
// account right now". Off hides it from new buyers. Money already sent to it
// is still verified, so receipt checks deliberately ignore the switch.
import mongoose from "mongoose";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { isCbeEnabled } from "./verifyCbe.service.js";
import { nameMatches } from "./receiver.service.js";

export const isAccountOn = (account) => account?.isActive !== false;

/** At least one account a buyer could actually pay into. */
export const hasPayableAccount = (accounts, cbeEnabled = isCbeEnabled()) =>
  (accounts || []).some(
    (a) => isAccountOn(a) && (a.provider !== "CBE" || cbeEnabled),
  );

/** True while the organizer has a published, unfinished event with paid tickets. */
export async function hasPaidEventsOnSale(userId, profileId) {
  const owners = [userId, profileId]
    .filter(Boolean)
    .map((id) => new mongoose.Types.ObjectId(String(id)));
  const events = await Event.find({
    adminId: { $in: owners },
    status: "published",
    deletedAt: null,
  })
    .select("dates")
    .lean();
  const open = events.filter((e) => !eventHasEnded(e)).map((e) => e._id);
  if (open.length === 0) return false;
  return Boolean(
    await TicketModel.exists({
      eventId: { $in: open },
      price: { $gt: 0 },
      isActive: { $ne: false },
    }),
  );
}

/** True when the payment went to an account that is switched off. */
export function paidIntoSwitchedOff(receiptName, accounts, provider) {
  const matching = (accounts || []).filter(
    (a) => a.provider === provider && nameMatches(receiptName, a.receiverName),
  );
  return matching.length > 0 && matching.every((a) => !isAccountOn(a));
}
