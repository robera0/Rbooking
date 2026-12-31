import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { receiptAttemptsFor } from "../service/receiptAttempts.service.js";

const A = "6b24007f73ad2babd9791786";
const B = "6b2402b173ad2babd9791bb5";
let dir;

const line = (id, extra = {}) =>
  JSON.stringify({
    time: "2026-12-17T15:37:46.894Z",
    reason: "RECEIVER_NAME_MISMATCH",
    message: "Invalid receiver name on receipt",
    verifier: { email: "x@example.com" },
    ticket: { userTicketId: id, orderNo: "ORD-1" },
    receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/DLH5PAFLOF",
    details: { receiptReceiver: "Someone" },
    ...extra,
  });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "attempts-"));
  process.env.LOG_DIR = dir;
});
afterEach(() => {
  delete process.env.LOG_DIR;
  fs.rmSync(dir, { recursive: true, force: true });
});

test("groups the receipts each order was tried with, newest first", async () => {
  fs.writeFileSync(
    path.join(dir, "ticket-verification-failures.log"),
    [
      line(A, { time: "2026-12-17T10:00:00Z", receiptUrl: "https://t.example/receipt/OLD" }),
      line(B),
      line(A, { time: "2026-12-17T11:00:00Z", receiptUrl: "https://t.example/receipt/NEW", reason: "TICKET_EXPIRED", message: "This order expired." }),
      "not json",
    ].join("\n"),
  );
  const result = await receiptAttemptsFor([A, B]);
  assert.equal(result[A].length, 2);
  assert.equal(result[A][0].receiptUrl, "https://t.example/receipt/NEW");
  assert.equal(result[A][0].reason, "TICKET_EXPIRED");
  assert.equal(result[B].length, 1);
});

test("orders with no attempts get an empty list, and a missing file is fine", async () => {
  const result = await receiptAttemptsFor([A]);
  assert.deepEqual(result[A], []);
});

test("ignores ids that are not order ids and caps how many are read", async () => {
  const result = await receiptAttemptsFor(["nope", A]);
  assert.deepEqual(Object.keys(result), [A]);
  const many = Array.from({ length: 80 }, (_, i) => i.toString(16).padStart(24, "0"));
  assert.equal(Object.keys(await receiptAttemptsFor(many)).length, 50);
});

test("keeps at most 5 attempts per order", async () => {
  fs.writeFileSync(
    path.join(dir, "ticket-verification-failures.log"),
    Array.from({ length: 9 }, (_, i) => line(A, { time: `2026-12-17T10:0${i}:00Z` })).join("\n"),
  );
  assert.equal((await receiptAttemptsFor([A]))[A].length, 5);
});
