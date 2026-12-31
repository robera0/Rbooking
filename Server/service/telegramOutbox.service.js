// The message queue: a MongoDB collection (production has no Redis), worked as
// soon as something is queued. Telegram allows about 30 messages a second.
import { TelegramMessage } from "../models/telegramMessage.model.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { callTelegram } from "./telegramApi.service.js";
import { renderMessage } from "../utils/telegramText.js";
import { openAppButton } from "../utils/telegramConfig.js";
import { logEvent } from "../utils/logger.js";

const MAX_ATTEMPTS = 5;
const GAP_MS = 40;
// A message claimed by a process that then died is taken up again.
const STALE_MS = 5 * 60_000;
const MINUTE = 60_000;
const PAUSE_SECONDS = 30;

let listener = null;
/** `listen` is called when a new message is due now. Null to stop. */
export const onQueued = (listen) => {
  listener = listen;
};

/** False when the same news was already queued. */
export async function queueMessage({ telegramId, kind, dedupeKey, payload, sendAfter = new Date() }) {
  try {
    const result = await TelegramMessage.updateOne(
      { dedupeKey },
      { $setOnInsert: { telegramId, kind, dedupeKey, payload, sendAfter, status: "queued", attempts: 0, createdAt: new Date() } },
      { upsert: true },
    );
    const isNew = result.upsertedCount === 1;
    // Not awaited: nobody buying a ticket waits for Telegram.
    if (isNew && sendAfter <= new Date()) listener?.();
    return isNew;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}

// One atomic step, so two workers can never send the same message.
const claimNext = (now) =>
  TelegramMessage.findOneAndUpdate(
    {
      $or: [
        { status: "queued", sendAfter: { $lte: now } },
        { status: "sending", claimedAt: { $lte: new Date(now.getTime() - STALE_MS) } },
      ],
    },
    { $set: { status: "sending", claimedAt: now } },
    { sort: { sendAfter: 1 }, new: true },
  ).lean();

const finish = (message, changes) => TelegramMessage.updateOne({ _id: message._id }, { $set: changes });

const stopFor = async (telegramId) => {
  await TelegramAccount.updateOne({ telegramId }, { canMessage: false });
  await TelegramMessage.updateMany({ telegramId, status: { $in: ["queued", "sending"] } }, { $set: { status: "stopped" } });
};

const toSendMessage = (message, account) => {
  const { text, button } = renderMessage(message.kind, account.language, message.payload);
  return {
    chat_id: message.telegramId,
    text,
    parse_mode: "HTML",
    ...(button && { reply_markup: { inline_keyboard: [[openAppButton(button.label, button.startParam)]] } }),
  };
};

async function retryLater(message, now) {
  const attempts = message.attempts + 1;
  await finish(message, {
    attempts,
    status: attempts >= MAX_ATTEMPTS ? "failed" : "queued",
    sendAfter: new Date(now.getTime() + attempts * MINUTE),
  });
  if (attempts >= MAX_ATTEMPTS) logEvent("warn", "telegram.message_failed", { kind: message.kind });
}

/** Sends one claimed message. Returns "sent", "failed" or, to pause, { pauseMs }. */
async function deliver(message, now, call) {
  const account = await TelegramAccount.findOne({ telegramId: message.telegramId }).select("language canMessage").lean();
  if (!account || account.canMessage === false) {
    await finish(message, { status: "stopped" });
    return "failed";
  }
  const answer = await call("sendMessage", toSendMessage(message, account));
  if (answer.ok) {
    await finish(message, { status: "sent" });
    return "sent";
  }
  if (answer.code === 429) {
    const pauseMs = (answer.retryAfter ?? PAUSE_SECONDS) * 1000;
    await finish(message, { status: "queued", sendAfter: new Date(now.getTime() + pauseMs) });
    return { pauseMs };
  }
  if (answer.blocked) await stopFor(message.telegramId);
  else await retryLater(message, now);
  return "failed";
}

export async function sendDueMessages(now = new Date(), limit = 500, { call = callTelegram, gapMs = GAP_MS } = {}) {
  const totals = { sent: 0, failed: 0 };
  for (let count = 0; count < limit; count += 1) {
    const message = await claimNext(now);
    if (!message) break;
    let outcome = "failed";
    try {
      outcome = await deliver(message, now, call);
    } catch (error) {
      logEvent("error", "telegram.send", { kind: message.kind, reason: error.message });
      await retryLater(message, now);
    }
    // Telegram asked for a pause: leave the rest for a later run.
    if (outcome.pauseMs) return { ...totals, pauseMs: outcome.pauseMs };
    totals[outcome] += 1;
    if (gapMs) await new Promise((resolve) => setTimeout(resolve, gapMs));
  }
  return totals;
}
