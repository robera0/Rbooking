import assert from "node:assert/strict";
import { test } from "node:test";
import { copyText } from "./copyText.js";

const page = (works) => {
  const box = { style: {}, select() {}, setSelectionRange() {}, remove: () => (box.removed = true) };
  return { box, createElement: () => box, body: { append() {} }, execCommand: () => works };
};
const refuses = { writeText: () => Promise.reject(new Error("NotAllowedError")) };

test("the clipboard is used where it is allowed", async () => {
  let text = "";
  assert.equal(await copyText("a", { clipboard: { writeText: async (value) => (text = value) } }), true);
  assert.equal(text, "a");
});

test("a refused or missing clipboard falls back to copying a selection", async () => {
  for (const clipboard of [refuses, undefined]) {
    const doc = page(true);
    assert.equal(await copyText("link", { clipboard, doc }), true);
    assert.equal(doc.box.value, "link");
    assert.equal(doc.box.removed, true);
  }
});

test("says so when neither way works", async () => {
  assert.equal(await copyText("link", { clipboard: refuses, doc: page(false) }), false);
});
