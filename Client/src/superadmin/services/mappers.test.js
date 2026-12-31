import { test } from "node:test";
import assert from "node:assert/strict";
import { stillPayable, tokenFromCode, toScanResult } from "./mappers.js";

test("reads the token from a ticket QR and keeps typed codes as they are", () => {
  assert.equal(tokenFromCode('{"userTicketId":"1","token":"ORD-aBc"}'), "ORD-aBc");
  assert.equal(tokenFromCode("  ORD-aBc "), "ORD-aBc");
});

test("a repeat scan is reported as used", () => {
  const out = toScanResult({ outcome: "already_scanned", scannedAt: "t", ticket: { orderNo: "O", name: "R", quantity: 1 }, event: {}, holder: {} }, "now");
  assert.equal(out.status, "used");
  assert.equal(out.ticket.usedAt, "t");
});

test("expired pending orders are not offered for approval", () => {
  assert.equal(stillPayable({ expiresAt: "2020-01-01" }), false);
  assert.equal(stillPayable({ expiresAt: null }), true);
});

test("an invitation is labelled as one", () => {
  const out = toScanResult({ type: "invitation", outcome: "checked_in", ticket: { orderNo: "I" }, event: {}, holder: { name: "Selam" } }, "now");
  assert.equal(out.ticket.ticketType, "Guest invitation");
});
