// The QR printed on a Telebirr receipt does not hold a web link. It holds
// base64 text of an EMV-style record whose last field is the receipt number
// (length byte + ASCII as hex), followed by a checksum field "6304XXXX".
const RECEIPT_BASE = "https://transactioninfo.ethiotelecom.et/receipt/";
const CHECKSUM = /6304[0-9A-F]{4}$/i;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const RECEIPT_NO = /^[A-Z0-9]+$/;

/** The receipt number inside a Telebirr receipt QR's text, or null. */
export function receiptNoFromTelebirrQr(input) {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (text.length < 20 || text.length > 600 || !BASE64.test(text)) return null;

  const record = Buffer.from(text, "base64").toString("latin1");
  if (!CHECKSUM.test(record)) return null;
  const body = record.replace(CHECKSUM, "");

  // Read backwards: <1 byte length><length bytes of ASCII, as hex>.
  for (let length = 8; length <= 16; length += 1) {
    const field = body.slice(-(length * 2 + 2));
    if (field.length !== length * 2 + 2) break;
    if (parseInt(field.slice(0, 2), 16) !== length) continue;
    const hex = field.slice(2);
    if (!/^[0-9A-Fa-f]+$/.test(hex)) continue;
    const receiptNo = Buffer.from(hex, "hex").toString("latin1");
    if (RECEIPT_NO.test(receiptNo)) return receiptNo;
  }
  return null;
}

/** The receipt page link for a scanned Telebirr receipt QR, or null. */
export function receiptUrlFromTelebirrQr(input) {
  const receiptNo = receiptNoFromTelebirrQr(input);
  return receiptNo ? `${RECEIPT_BASE}${receiptNo}` : null;
}
