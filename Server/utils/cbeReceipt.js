// Turns what a buyer pasted (or staff scanned) into something the CBE check
// accepts: a CBE receipt link, or a receipt ID / FT reference.
const CBE_HOST = /(^|\.)cbe\.com\.et$/i;
const LINK = /(?:https?:\/\/)?[a-z0-9.-]+\.cbe\.com\.et(?::\d+)?[^\s"'<>]*/i;
const FT_REFERENCE = /^FT[A-Z0-9]{8,20}$/i;
const RECEIPT_ID = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]{10,60}$/;

const asUrl = (text) => {
  try {
    return new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
};

/** A CBE receipt link found anywhere in the text, or null. */
export function cbeLink(input) {
  if (typeof input !== "string" || input.length > 800) return null;
  const found = input.match(LINK)?.[0]?.replace(/[.,;)\]]+$/, "");
  if (!found) return null;
  const url = asUrl(found);
  return url && CBE_HOST.test(url.hostname) ? url.href : null;
}

/** The link, receipt ID or FT reference to look up, or null. */
export function cleanCbeReference(input) {
  const link = cbeLink(input);
  if (link) return link;
  const text = String(input ?? "").trim();
  return FT_REFERENCE.test(text) || RECEIPT_ID.test(text) ? text : null;
}

export const isFtReference = (value) => FT_REFERENCE.test(String(value ?? ""));
