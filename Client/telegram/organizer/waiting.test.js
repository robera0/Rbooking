import assert from "node:assert/strict";
import { test } from "node:test";
import { isPaidEvent, isWaiting } from "./eventModel.js";

const waiting = { state: "waiting", eventId: "another" };
const paidDraft = { status: "draft", priceRanges: [{ min: 300 }] };

test("every paid draft waits, not only the last one sent", () => {
  assert.equal(isWaiting(paidDraft, waiting), true);
});

test("free drafts, live events and answered organizers do not wait", () => {
  assert.equal(isWaiting({ ...paidDraft, priceRanges: [{ min: 0 }] }, waiting), false);
  assert.equal(isWaiting({ ...paidDraft, status: "scheduled" }, waiting), false);
  assert.equal(isWaiting(paidDraft, { state: "approved" }), false);
  assert.equal(isWaiting(paidDraft, undefined), false);
});

test("a switched-off paid ticket does not make an event paid", () => {
  assert.equal(isPaidEvent({ priceRanges: [{ min: 300, isActive: false }, { min: 0 }] }), false);
  assert.equal(isPaidEvent({}), false);
});
