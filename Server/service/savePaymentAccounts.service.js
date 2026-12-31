// Where an organizer's buyers send money. Shared by the website settings page
// and the Telegram mini app, so both check, record and publish a change alike.
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { clearSingleEventCache } from "../config/redis.js";
import { recordAudit } from "./audit.service.js";
import { hasPaidEventsOnSale, hasPayableAccount } from "./paymentAccounts.service.js";

const maskAccounts = (methods = []) =>
  methods.map((method) => ({
    provider: method.provider,
    account: `…${String(method.accountNumber ?? "").slice(-4)}`,
    receiverName: method.receiverName || "",
  }));

const PROVIDERS = ["Telebirr", "CBE"];

// Telebirr and CBE are the providers wired up for payment verification.
export const problemWithMethods = (methods) => {
  if (methods.some((pm) => !PROVIDERS.includes(pm.provider))) {
    return "Only Telebirr and CBE are supported as payment providers";
  }
  const badCbe = methods.some(
    (pm) => pm.provider === "CBE" && !/^\d{13}$/.test(String(pm.accountNumber ?? "").replace(/\s/g, "")),
  );
  return badCbe ? "A CBE account number has 13 digits" : "";
};

// Telebirr's receipt API only ever returns the payer's first name, so a
// receiver name saved with a surname can never match. CBE shows the full name.
export const normalizeMethods = (methods) =>
  methods.map((pm) => ({
    ...pm,
    receiverName:
      pm.provider === "CBE" ? pm.receiverName?.trim() || "" : pm.receiverName?.trim().split(/\s+/)[0] || "",
    ...(pm.provider === "CBE" && { accountNumber: String(pm.accountNumber).replace(/\s/g, "") }),
  }));

async function clearEventPages(ownerIds) {
  const events = await Event.find({ adminId: { $in: ownerIds } }).select("_id").lean();
  for (const event of events) await clearSingleEventCache(event._id.toString());
}

/**
 * Replaces the organizer's payment accounts. Answers with the sentence to show
 * when the change is refused, and nothing when it is saved.
 */
export async function savePaymentAccounts(req, adminId, paymentMethods) {
  const problem = problemWithMethods(paymentMethods);
  if (problem) return problem;
  const methods = normalizeMethods(paymentMethods);
  const previous = await AdminProfile.findOne({ userId: adminId }).select("paymentMethods").lean();
  if (!hasPayableAccount(methods) && (await hasPaidEventsOnSale(adminId, previous?._id))) {
    return "Keep at least one payment account on while you have paid tickets on sale";
  }
  const profile = await AdminProfile.findOneAndUpdate(
    { userId: adminId },
    { $set: { paymentMethods: methods } },
    { new: true, runValidators: true },
  );
  // Where buyers' money goes: keep a record of every change.
  await recordAudit({
    req,
    action: "payment.accounts",
    entityType: "organizer",
    entityId: String(profile?._id ?? adminId),
    message: "Payment accounts changed",
    before: maskAccounts(previous?.paymentMethods),
    after: maskAccounts(methods),
  });
  // Buyers see the change at once.
  if (profile) await clearEventPages([profile._id, adminId]);
  return "";
}
