import { test } from "node:test";
import assert from "node:assert/strict";
import {
  receiptNoFromTelebirrQr,
  receiptUrlFromTelebirrQr,
} from "../utils/telebirrQr.js";

// Decoded from the QR on a real Telebirr receipt page.
const REAL =
  "ODAxODAwMDIwNjAxMDI5MTAyMDEzMTgxMjQwMDBBNDQ0YzMzMzgzMjM2NTk1NzMzNDc2MzA0NkI1MA==";

test("reads the receipt number from a real receipt QR", () => {
  assert.equal(receiptNoFromTelebirrQr(REAL), "DL3826YW3G");
  assert.equal(receiptNoFromTelebirrQr(`  ${REAL}\n`), "DL3826YW3G");
  assert.equal(
    receiptUrlFromTelebirrQr(REAL),
    "https://transactioninfo.ethiotelecom.et/receipt/DL3826YW3G",
  );
});

test("ignores anything that is not such a QR", () => {
  const b64 = (s) => Buffer.from(s).toString("base64");
  for (const input of [
    null,
    "",
    "hello",
    "https://example.com/x",
    '{"userTicketId":"1","token":"ORD-1"}',
    b64("just some ordinary base64 text here"),
    b64("80180002060102910201316304ABCD"),
    b64("0A2f2f2f2f2f2f2f2f2f2f63046B50"),
  ]) {
    assert.equal(receiptNoFromTelebirrQr(input), null, String(input));
  }
});
