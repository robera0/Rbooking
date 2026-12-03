// CBE receipts are checked through verify.et (Telebirr stays on Odit).
// Needs VERIFY_ET_API_KEY in the server's environment.
import axios from "axios";
import { isFtReference } from "../utils/cbeReceipt.js";

const VERIFY_URL = "https://verify.et/api/verify?waitMs=5000";

export const isCbeEnabled = () => Boolean(process.env.VERIFY_ET_API_KEY);

const digits = (value) => String(value ?? "").replace(/\D/g, "");

/** verify.et's answer in the same shape the Telebirr check returns. */
export function toReceipt(item) {
  return {
    transactionStatus: item.verified === true ? "Completed" : "Not completed",
    creditedPartyName: item.receiverName,
    receiverAccount: item.receiverAccount ?? null,
    settledAmount: item.amount,
    receiptNo: item.receiptNumber || item.referenceNumber || null,
    paymentDate: item.timestamp ?? null,
    payerName: item.senderName ?? null,
  };
}

/**
 * Looks one CBE receipt up. Returns { receipt } or { error }.
 * `accountNumber` is the organizer's CBE account; older FT references cannot
 * be checked without it.
 */
export default async function verifyCbeReceipt(
  reference,
  { accountNumber, http = axios, apiKey = process.env.VERIFY_ET_API_KEY } = {},
) {
  if (!apiKey) return { error: "CBE payments are not available yet." };

  const body = { bank: "cbe", reference };
  if (isFtReference(reference) && digits(accountNumber).length >= 8) {
    body.accountSuffix = digits(accountNumber).slice(-8);
  }

  try {
    const response = await http.post(VERIFY_URL, body, {
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
      timeout: 15000,
    });
    if (response.status === 202) {
      return { error: "CBE is still checking this receipt. Try again in a moment." };
    }
    const item = Array.isArray(response.data?.data)
      ? response.data.data[0]
      : response.data?.data;
    if (!response.data?.success || !item) {
      return { error: "Could not verify this CBE receipt. Check the link and try again." };
    }
    return { receipt: toReceipt(item) };
  } catch (error) {
    const status = error.response?.status;
    // A bad or unknown receipt is the buyer's problem to fix; anything else
    // (our key, their outage) must not look like a bad receipt.
    if (status === 400 || status === 404 || status === 422) {
      return { error: "Could not verify this CBE receipt. Check the link and try again." };
    }
    console.error("CBE verification failed:", status || error.message);
    return { error: "CBE verification is not available right now. Try again shortly." };
  }
}
