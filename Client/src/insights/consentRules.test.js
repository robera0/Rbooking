import test from "node:test";
import assert from "node:assert/strict";
import { browserSaysNo, decide, mayStart, noticeBottom, noticeOffset } from "./consentRules.js";

test("when collecting and when showing the notice", () => {
  const base = { on: true, ask: false, choice: "", refused: false };
  // Counted without a banner; settings pages and the privacy page explain it.
  assert.deepEqual(decide(base), { collect: true, notice: false });
  assert.deepEqual(decide({ ...base, ask: true }), { collect: false, notice: true });
  assert.deepEqual(decide({ ...base, choice: "ok" }), { collect: true, notice: false });
  assert.deepEqual(decide({ ...base, choice: "no" }), { collect: false, notice: false });
  assert.deepEqual(decide({ ...base, refused: true }), { collect: false, notice: false });
  assert.deepEqual(decide({ ...base, on: false }), { collect: false, notice: false });
});

test("Do Not Track and Global Privacy Control mean no", () => {
  assert.ok(browserSaysNo({ doNotTrack: "1" }));
  assert.ok(browserSaysNo({ globalPrivacyControl: true }));
  assert.ok(!browserSaysNo({ doNotTrack: null }));
});

test("a frame or ?insights=off starts nothing", () => {
  assert.ok(mayStart({ search: "", framed: false, surface: "web" }));
  assert.ok(!mayStart({ search: "?insights=off", framed: false, surface: "web" }));
  assert.ok(!mayStart({ search: "", framed: true, surface: "web" }));
  // Telegram's web version shows mini apps in a frame.
  assert.ok(mayStart({ search: "", framed: true, surface: "telegram", launched: true }));
  assert.ok(!mayStart({ search: "", framed: true, surface: "telegram", launched: false }));
});

test("the notice sits above whatever is pinned to the bottom", () => {
  assert.equal(noticeOffset([], 800), 8);
  assert.equal(noticeOffset([{ top: 700, bottom: 776 }, { top: 624, bottom: 696 }], 800), 184);
  // Hidden bars and bars higher up are not bottom bars.
  assert.equal(noticeOffset([{ top: 0, bottom: 0 }, { top: 100, bottom: 160 }], 800), 8);
});

test("above a bar the phone's own edge is not added again", () => {
  assert.equal(noticeBottom([{ top: 700, bottom: 784 }], 784), "92px");
  assert.match(noticeBottom([], 784), /^calc\(8px \+ env/);
});
