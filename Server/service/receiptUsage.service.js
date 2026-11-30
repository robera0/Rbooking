import { UserTicketModel } from "../models/userTicket.model.js";
import { AddonOrder } from "../models/addonOrder.model.js";

// A Telebirr receipt may pay for exactly one thing: a ticket order or an
// add-on order. True when the receipt number is already attached to either.
export async function isReceiptUsed(receiptNo) {
  if (!receiptNo) return false;
  const [ticket, addon] = await Promise.all([
    UserTicketModel.exists({ referenceId: receiptNo }),
    AddonOrder.exists({ referenceId: receiptNo }),
  ]);
  return Boolean(ticket || addon);
}
