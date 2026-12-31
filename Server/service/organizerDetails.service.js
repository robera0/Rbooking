// An organizer's name, phone and payment accounts, as the Telegram mini app and
// the phone app show and change them.
import { AdminProfile } from "../models/adminProfile.model.js";
import { hasPayableAccount } from "./paymentAccounts.service.js";
import { recordAudit } from "./audit.service.js";
import { approvalOf } from "./paidSaleApproval.service.js";
import { isCbeEnabled } from "./verifyCbe.service.js";

const accountsOf = (profile) =>
  (profile?.paymentMethods ?? []).map(({ provider, accountNumber, receiverName, isActive }) => ({
    provider,
    accountNumber,
    receiverName,
    isActive: isActive !== false,
  }));

/**
 * `editable`: may these be changed here (the screens call this madeInTelegram).
 * `needsApproval`: does Paysso have to approve paid sales.
 */
export async function describeOrganizer(userId, { editable, needsApproval }) {
  const profile = await AdminProfile.findOne({ userId }).lean();
  const paymentMethods = accountsOf(profile);
  return {
    organizationName: profile?.organizationName ?? "",
    phone: profile?.phone ?? "",
    madeInTelegram: editable,
    cbeEnabled: isCbeEnabled(),
    payable: hasPayableAccount(paymentMethods),
    paymentMethods,
    approval: approvalOf(profile, needsApproval),
  };
}

/** Paysso knows an organizer by name and phone, so a change is on record. */
export async function changeOrganizerDetails(req, userId, changes, message) {
  const previous = await AdminProfile.findOneAndUpdate({ userId }, { $set: changes }).lean();
  await recordAudit({
    req,
    action: "organizer.details",
    entityType: "organizer",
    entityId: String(previous?._id ?? userId),
    message,
    before: Object.fromEntries(Object.keys(changes).map((key) => [key, previous?.[key]])),
    after: changes,
  });
}
