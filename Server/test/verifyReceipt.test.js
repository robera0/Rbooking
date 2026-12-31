import { test } from "node:test";
import assert from "node:assert/strict";
process.env.API_KEY ||= "test";
const { default: verifyReceipt } = await import("../service/verifyRecipt.service.js");

const failing = (error) => ({ http: { post: async () => { throw error; } } });

test("a slow Telebirr is not blamed on the buyer's link", async () => {
  const slow = Object.assign(new Error("timeout of 30000ms exceeded"), { code: "ECONNABORTED" });
  const { error } = await verifyReceipt("x", failing(slow));
  assert.match(error, /too long/);
  assert.doesNotMatch(error, /invalid/i);
});
test("a 502 does not claim the link is wrong", async () => {
  const { error } = await verifyReceipt("x", failing({ response: { status: 502, data: { ok: false } } }));
  assert.match(error, /try again/);
  assert.doesNotMatch(error, /invalid/i);
});
test("a problem with our key still surfaces as our error", async () => {
  await assert.rejects(verifyReceipt("x", failing(Object.assign(new Error("401"), { response: { status: 401, data: {} } }))));
});
