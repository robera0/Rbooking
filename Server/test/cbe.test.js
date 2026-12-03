import { test } from "node:test";
import assert from "node:assert/strict";
import { cbeLink, cleanCbeReference } from "../utils/cbeReceipt.js";
import verifyCbeReceipt from "../service/verifyCbe.service.js";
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

const answer = (data, status = 200) => ({
  post: async (url, body, options) => {
    answer.last = { url, body, options };
    return { status, data };
  },
});
const item = { verified: true, amount: 1000, receiverName: "Selam Tadesse", receiverAccount: "1****7441", receiptNumber: "R1", timestamp: "2026-12-04T08:00:00Z" };

test("maps a verified answer to the shared receipt shape", async () => {
  const out = await verifyCbeReceipt("fHCxy3xample", { apiKey: "k", http: answer({ success: true, data: [item] }) });
  assert.deepEqual(
    [out.receipt.transactionStatus, out.receipt.creditedPartyName, out.receipt.settledAmount, out.receipt.receiptNo],
    ["Completed", "Selam Tadesse", 1000, "R1"],
  );
  assert.equal(answer.last.options.headers["x-api-key"], "k");
  assert.deepEqual(answer.last.body, { bank: "cbe", reference: "fHCxy3xample" });
});

test("sends the account suffix only for FT references", async () => {
  await verifyCbeReceipt("FT26336ABCDE", { apiKey: "k", accountNumber: "1000123457441", http: answer({ success: true, data: [item] }) });
  assert.equal(answer.last.body.accountSuffix, "23457441");
});

test("unverified, pending, missing key and outages never look like success", async () => {
  const unverified = await verifyCbeReceipt("x1abcdefghij", { apiKey: "k", http: answer({ success: true, data: [{ ...item, verified: false }] }) });
  assert.notEqual(unverified.receipt.transactionStatus, "Completed");
  assert.ok((await verifyCbeReceipt("x1abcdefghij", { apiKey: "k", http: answer({}, 202) })).error);
  assert.ok((await verifyCbeReceipt("x1abcdefghij", { apiKey: "", http: answer({}) })).error);
  const down = { post: async () => { throw Object.assign(new Error("boom"), { response: { status: 500 } }); } };
  assert.match((await verifyCbeReceipt("x1abcdefghij", { apiKey: "k", http: down })).error, /not available/);
});

test("the masked receiving account must match the organizer's", () => {
  const methods = [{ provider: "CBE", accountNumber: "1000123457441", receiverName: "Selam Tadesse" }];
  assert.equal(receiverAccountMatches("1****7441", methods), true);
  assert.equal(receiverAccountMatches("1****9999", methods), false);
  assert.equal(receiverAccountMatches(null, methods), true);
  assert.equal(resolveReceiver("Selam Tadesse", methods, "CBE").provider, "CBE");
  assert.equal(resolveReceiver("Selam Tadesse", methods), null);
});
