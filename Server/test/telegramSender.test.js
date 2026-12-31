import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestMongo } from "./helpers/testMongo.js";
import { useTelegramEnv } from "./helpers/telegramFixtures.js";

useTelegramEnv();
const { queueMessage, sendDueMessages, onQueued } = await import("../service/telegramOutbox.service.js");
const { createSender } = await import("../service/telegramSender.service.js");
const { TelegramAccount } = await import("../models/telegramAccount.model.js");
const { TelegramMessage } = await import("../models/telegramMessage.model.js");

let mongo;
let n = 0;
before(async () => {
  mongo = await startTestMongo();
  await Promise.all([TelegramAccount.init(), TelegramMessage.init()]);
});
after(async () => mongo.stop());
beforeEach(async () => {
  onQueued(null);
  await Promise.all([TelegramAccount, TelegramMessage].map((m) => m.deleteMany({})));
  await TelegramAccount.create({ telegramId: "1" });
});

const queue = (extra = {}) =>
  queueMessage({ telegramId: "1", kind: "confirmed", dedupeKey: `s${++n}`, payload: { eventName: "Jazz", quantity: 1 }, ...extra });
const until = async (check) => {
  for (let i = 0; i < 100 && !(await check()); i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.ok(await check());
};

test("a queued message is sent at once, without waiting for the minute", async () => {
  const sent = [];
  const sender = createSender({
    send: (now) => sendDueMessages(now, 10, { gapMs: 0, call: async (_, body) => (sent.push(body.chat_id), { ok: true }) }),
  });
  onQueued(sender.wake);
  await queue();
  await until(() => sent.length === 1);
});

test("only news that is new and due wakes the sender", async () => {
  let woken = 0;
  onQueued(() => (woken += 1));
  await queue({ dedupeKey: "same" });
  await queue({ dedupeKey: "same" });
  await queue({ sendAfter: new Date(Date.now() + 60_000) });
  assert.equal(woken, 1);
});

test("a message queued while others are being sent is not left behind", async () => {
  let runs = 0;
  let release;
  const sender = createSender({
    send: () => {
      runs += 1;
      return runs === 1 ? new Promise((resolve) => (release = () => resolve({}))) : Promise.resolve({});
    },
  });
  const first = sender.wake();
  sender.wake();
  sender.wake();
  assert.equal(runs, 1);
  release();
  await first;
  assert.equal(runs, 2);
});

test("nothing is sent while Telegram has asked for a pause", async () => {
  let now = 1_000_000;
  let runs = 0;
  const sender = createSender({ clock: () => now, send: async () => ((runs += 1), runs === 1 ? { pauseMs: 30_000 } : {}) });
  await sender.wake();
  await sender.wake();
  assert.equal(runs, 1);
  now += 30_000;
  await sender.wake();
  assert.equal(runs, 2);
});

test("Telegram's pause is reported by a run", async () => {
  await queue();
  const result = await sendDueMessages(new Date(), 10, { gapMs: 0, call: async () => ({ ok: false, code: 429, retryAfter: 7 }) });
  assert.equal(result.pauseMs, 7000);
});

test("a failed run does not stop later ones", async () => {
  let runs = 0;
  const sender = createSender({ send: async () => { runs += 1; if (runs === 1) throw new Error("down"); return {}; } });
  await sender.wake();
  await sender.wake();
  assert.equal(runs, 2);
});
