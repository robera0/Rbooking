import { UserTicketModel } from "../models/userTicket.model.js";
import { AddonOrder } from "../models/addonOrder.model.js";
import { ReservationModel } from "../models/reservation.model.js";

// A receipt may pay for exactly one thing: a ticket order, an add-on order or
// a club table. True when the receipt number is already attached to any.
export async function isReceiptUsed(receiptNo, { exceptId } = {}) {
  if (!receiptNo) return false;
  // A CBE reference is stored as "CBE-FT…" by the automatic check, and may be
  // typed without the prefix by an admin.
  const bare = String(receiptNo).replace(/^CBE-/i, "");
  const forms = /^FT[A-Z0-9]+$/i.test(bare) ? [bare.toUpperCase(), `CBE-${bare.toUpperCase()}`, receiptNo] : [receiptNo];
  const filter = { referenceId: { $in: forms }, ...(exceptId && { _id: { $ne: exceptId } }) };
  const found = await Promise.all(
    [UserTicketModel, AddonOrder, ReservationModel].map((m) => m.exists(filter)),
  );
  return found.some(Boolean);
}
