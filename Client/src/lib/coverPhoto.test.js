import assert from "node:assert/strict";
import { test } from "node:test";
import { sendCover } from "./coverPhoto.js";

const photo = new File(["x"], "photo.jpg", { type: "image/jpeg" });
const run = async (...answers) => {
  const sent = [];
  const ok = await sendCover(photo, async (body) => {
    sent.push(body.get("coverPage").name);
    const answer = answers[sent.length - 1];
    if (answer) throw answer;
  }, async () => {});
  return { ok, times: sent.length };
};

test("a photo lost on the way is sent again", async () => {
  assert.deepEqual(await run(new Error("Network Error"), { response: { status: 503 } }, null), { ok: true, times: 3 });
});

test("it gives up after three tries, and at once when refused", async () => {
  const lost = new Error("Network Error");
  assert.deepEqual(await run(lost, lost, lost), { ok: false, times: 3 });
  assert.deepEqual(await run({ response: { status: 400 } }), { ok: false, times: 1 });
});
