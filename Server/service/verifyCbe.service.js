// CBE receipts are checked through Odit, with the same API_KEY as Telebirr.
// Set CBE_PAYMENTS=off on the server to stop offering CBE.
import oditClient from "./oditClient.service.js";
import { cbeLink, isFtReference } from "../utils/cbeReceipt.js";

const WAIT_MS = 15000;

export const isCbeEnabled = () =>
  Boolean(process.env.API_KEY) && process.env.CBE_PAYMENTS !== "off";

const digits = (value) => String(value ?? "").replace(/\D/g, "");

const BAD_RECEIPT = "Could not verify this CBE receipt. Check the link and try again.";
const UNAVAILABLE = "CBE verification is not available right now. Try again shortly.";

/** Odit only takes links, so build one from what the buyer pasted. */
function receiptLink(reference, accountNumber) {
  const link = cbeLink(reference);
  if (link) return link;
  if (!isFtReference(reference)) return `https://mbreciept.cbe.com.et/${reference}`;
  // CBE only shows a receipt to someone who knows 8 digits of an account on it.
  const suffix = digits(accountNumber).slice(-8);
  if (suffix.length < 8) return null;
  return `https://apps.cbe.com.et:100/?id=${reference.toUpperCase()}${suffix}`;
}

// PDF receipts say "12/11/2026, 3:05:09 PM": month first, Addis time.
const PDF_TIME = /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)$/i;

function paymentTime(value) {
  const found = String(value ?? "").trim().match(PDF_TIME);
  if (!found) return value ?? null;
  const [, month, day, year, hour, minute, second, half] = found;
  const hour24 = (Number(hour) % 12) + (half.toUpperCase() === "PM" ? 12 : 0);
  const two = (n) => String(n).padStart(2, "0");
  return `${year}-${two(month)}-${two(day)}T${two(hour24)}:${minute}:${second}+03:00`;
}

/** Odit's CBE receipt in the same shape the Telebirr check returns. */
export function toReceipt(receipt) {
  const failed = receipt.status === "FAILED" || receipt.statusDesc === "FAILURE";
  return {
    transactionStatus: failed ? "Not completed" : "Completed",
    creditedPartyName: receipt.receiverName,
    receiverAccount: receipt.receiverAccount ?? null,
    // What reached the receiver; totalAmount also includes the bank's fees.
    settledAmount: receipt.transferredAmount,
    receiptNo: receipt.reference ? String(receipt.reference).toUpperCase() : null,
    paymentDate: paymentTime(receipt.paymentDate),
    payerName: receipt.payerName ?? null,
  };
}

function failureMessage(error) {
  const status = error.response?.status;
  const reason = String(error.response?.data?.error ?? "");
  if (/marks this transfer failed/i.test(reason)) {
    return "CBE says this transfer failed, so it cannot be used.";
  }
  // A bad or unknown receipt is the buyer's to fix; anything else (our key,
  // our quota, a busy bank) must not look like a bad receipt.
  const badReceipt =
    (status === 400 || status === 502) && !/gave up waiting/i.test(reason);
  if (badReceipt && error.response?.data?.ok === false) return BAD_RECEIPT;
  console.error("CBE verification failed:", status || error.message, reason);
  return UNAVAILABLE;
}

/**
 * Looks one CBE receipt up. Returns { receipt } or { error }.
 * `accountNumber` is the organizer's CBE account; FT references cannot be
 * checked without it.
 */
export default async function verifyCbeReceipt(
  reference,
  { accountNumber, http = oditClient, apiKey = process.env.API_KEY } = {},
) {
  if (!apiKey) return { error: "CBE payments are not available yet." };

  const url = receiptLink(reference, accountNumber);
  if (!url) return { error: "Paste the full link from your CBE receipt." };

  try {
    const response = await http.post(
      "/verify",
      { url, waitMs: WAIT_MS },
      { timeout: WAIT_MS + 5000 },
    );
    if (response.status === 202) {
      return { error: "CBE is still checking this receipt. Try again in a minute." };
    }
    if (response.data?.ok !== true || !response.data.receipt) {
      return { error: BAD_RECEIPT };
    }
    return { receipt: toReceipt(response.data.receipt) };
  } catch (error) {
    return { error: failureMessage(error) };
  }
}
