// What the server insists on for events saved from the Telegram mini app. The
// page checks the same things; these hold when it does not.
import { TicketModel } from "../models/ticket.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { hasPayableAccount } from "./paymentAccounts.service.js";
import { hasPaid, tiersFrom } from "./paidSaleApproval.service.js";

const STATUSES = ["draft", "published", "cancelled"];
const NO_TICKET = "Add at least one ticket before publishing";
const NO_ACCOUNT = "Add a payment account before selling paid tickets";

/** A new event has no tickets yet, so it can only be a draft. */
export const telegramCreateProblem = (status) =>
  status === undefined || status === "draft" ? "" : "Save the event as a draft first, then add tickets and publish";

const isOn = (tier) => tier?.isActive !== false && tier?.isActive !== "false";

export async function telegramSaveProblem({ userId, eventId, status, finalStatus, publishing, priceRanges, where = "Telegram" }) {
  if (status !== undefined && !STATUSES.includes(status)) return `That change is not available in ${where}`;
  if (priceRanges !== undefined && !Array.isArray(priceRanges)) return "Tickets must be a list";
  if (finalStatus !== "published" || (!publishing && priceRanges === undefined)) return "";
  // The tickets as they will be after this save.
  const tiers = priceRanges ? tiersFrom(priceRanges) : await TicketModel.find({ eventId }).select("price isActive").lean();
  const active = tiers.filter(isOn);
  if (!active.length) return NO_TICKET;
  if (!hasPaid(active)) return "";
  const profile = await AdminProfile.findOne({ userId }).select("paymentMethods").lean();
  return hasPayableAccount(profile?.paymentMethods) ? "" : NO_ACCOUNT;
}
