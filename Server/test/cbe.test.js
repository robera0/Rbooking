import { test } from "node:test";
import assert from "node:assert/strict";
import { cbeLink, cleanCbeReference } from "../utils/cbeReceipt.js";
import verifyCbeReceipt, { isCbeEnabled } from "../service/verifyCbe.service.js";
import { receiverAccountMatches, resolveReceiver } from "../service/receiver.service.js";

test("finds a CBE link in pasted text and rejects look-alikes", () => {
  assert.equal(cbeLink("see https://mbreciept.cbe.com.et/abc123XYZ."), "https://mbreciept.cbe.com.et/abc123XYZ");
  assert.equal(cbeLink("https://cbe.com.et.evil.com/x"), null);
  assert.equal(cbeLink("https://transactioninfo.ethiotelecom.et/receipt/ABC"), null);
});

test("accepts a receipt ID or FT reference, not ordinary words", () => {
  assert.equal(cleanCbeReference(" FT26336ABCDE "), "FT26336ABCDE");
  assert.equal(cleanCbeReference("fHCxy3xampleRcpt1"), "fHCxy3xampleRcpt1");
  assert.equal(cleanCbeReference("hello"), null);
  assert.equal(cleanCbeReference(""), null);
});

// Odit answers { ok, receipt } for every bank.
const answer = (data, status = 200) => ({
  post: async (url, body, options) => {
    answer.last = { url, body, options };
    return { status, data };
  },
});
const failing = (status, data) => ({
  post: async () => {
    throw Object.assign(new Error("boom"), { response: { status, data } });
  },
});
const mobile = {
  source: "mb-json", receiverName: "Selam Tadesse", receiverAccount: "1********7441",
  transferredAmount: 1000, totalAmount: 1000.61, reference: "FT26336ABCDE",
  paymentDate: "2026-12-04T08:00:00Z", payerName: "Abel", status: "COMPLETED", statusDesc: "SUCCESS",
};
const ok = (receipt = mobile) => answer({ ok: true, providerKey: "cbe", receipt });
const check = (reference, http, extra) => verifyCbeReceipt(reference, { apiKey: "k", http, ...extra });
const LINK = "https://mbreciept.cbe.com.et/abc123XYZabc123XYZ";

test("a CBE link goes to Odit and comes back in the shared receipt shape", async () => {
  const { receipt } = await check(LINK, ok());
  assert.equal(answer.last.url, "/verify");
  assert.equal(answer.last.body.url, LINK);
  assert.deepEqual(receipt, {
    transactionStatus: "Completed",
    creditedPartyName: "Selam Tadesse",
    receiverAccount: "1********7441",
    // What reached the organizer, not the total with bank fees.
    settledAmount: 1000,
    receiptNo: "FT26336ABCDE",
    paymentDate: "2026-12-04T08:00:00Z",
    payerName: "Abel",
  });
});

test("an FT reference is turned into a link using the organizer's account", async () => {
  await check("ft26336abcde", ok(), { accountNumber: "1000123457441" });
  assert.equal(answer.last.body.url, "https://apps.cbe.com.et:100/?id=FT26336ABCDE23457441");
});

test("an FT reference without an account asks for the link instead", async () => {
  assert.match((await check("FT26336ABCDE", ok())).error, /link/i);
});

test("a receipt ID is turned into a link", async () => {
  await check("fHCxy3xampleRcpt1", ok());
  assert.equal(answer.last.body.url, "https://mbreciept.cbe.com.et/fHCxy3xampleRcpt1");
});

test("PDF receipt dates (month first, Addis time) become standard times", async () => {
  const at = async (paymentDate) => (await check(LINK, ok({ ...mobile, source: "cbe-pdf", paymentDate }))).receipt.paymentDate;
  assert.equal(await at("12/11/2026, 3:05:09 PM"), "2026-12-11T15:05:09+03:00");
  assert.equal(await at("1/2/2026, 12:00:00 AM"), "2026-01-02T00:00:00+03:00");
  assert.equal(await at("1/2/2026, 12:30:00 PM"), "2026-01-02T12:30:00+03:00");
  assert.equal(await at("1/2/2026, 00:00:00 AM"), "2026-01-02T00:00:00+03:00");
  assert.equal(await at("something else"), "something else");
});

test("a failed transfer is never accepted", async () => {
  for (const bad of [{ status: "FAILED" }, { statusDesc: "FAILURE" }]) {
    const { receipt } = await check(LINK, ok({ ...mobile, ...bad }));
    assert.notEqual(receipt.transactionStatus, "Completed");
  }
  const refused = failing(502, { ok: false, error: "the bank marks this transfer failed", receipt: mobile });
  assert.match((await check(LINK, refused)).error, /failed/i);
  assert.ok((await check(LINK, answer({ ok: false, error: "nope", receipt: mobile }))).error);
});

test("bad receipts, slow banks and outages each say what happened", async () => {
  assert.match((await check(LINK, failing(502, { ok: false, error: "not found" }))).error, /check the link/i);
  assert.match((await check(LINK, failing(400, { ok: false, error: "URL not supported" }))).error, /check the link/i);
  assert.match((await check(LINK, failing(400, { ok: false, error: "gave up waiting 30s for a slot" }))).error, /not available/i);
  assert.match((await check(LINK, failing(401, {}))).error, /not available/i);
  assert.match((await check(LINK, failing(429, {}))).error, /not available/i);
  assert.match((await check(LINK, answer({ processingStatus: "queued" }, 202))).error, /still checking/i);
  assert.ok((await verifyCbeReceipt(LINK, { apiKey: "", http: ok() })).error);
});

test("CBE is on with the Odit key, and can be switched off", () => {
  const before = process.env.CBE_PAYMENTS;
  delete process.env.CBE_PAYMENTS;
  assert.equal(isCbeEnabled(), true);
  process.env.CBE_PAYMENTS = "off";
  assert.equal(isCbeEnabled(), false);
  if (before === undefined) delete process.env.CBE_PAYMENTS;
  else process.env.CBE_PAYMENTS = before;
});

test("the masked receiving account must match the organizer's", () => {
  const methods = [{ provider: "CBE", accountNumber: "1000123457441", receiverName: "Selam Tadesse" }];
  assert.equal(receiverAccountMatches("1****7441", methods), true);
  assert.equal(receiverAccountMatches("1****9999", methods), false);
  assert.equal(receiverAccountMatches(null, methods), true);
  assert.equal(resolveReceiver("Selam Tadesse", methods, "CBE").provider, "CBE");
  assert.equal(resolveReceiver("Selam Tadesse", methods), null);
});
