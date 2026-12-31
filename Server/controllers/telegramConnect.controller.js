import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import { connectAccount, disconnect } from "../service/telegramAccount.service.js";
import { getTelegramPayment } from "../service/telegramPayment.service.js";
import { sessionFor } from "./telegram.controller.js";
import { logEvent } from "../utils/logger.js";

const SLOTS = ["buyer", "organizer"];
const MAX_EMAIL = 254;
const MAX_PASSWORD = 200;

const isText = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max;

// Only the buyer token of the mini app manages connections.
const telegramIdOf = (req) => {
  const { telegram } = req.user ?? {};
  if (telegram?.slot !== "buyer") throw new AppError("Open this page from Telegram", 403);
  return telegram.telegramId;
};

const answer = async (res, account) =>
  res.json({ success: true, ...(await sessionFor(account)), paymentMode: await getTelegramPayment() });

// POST /api/telegram/connect
export const connect = catchAsync(async (req, res) => {
  const telegramId = telegramIdOf(req);
  const { slot, email, password } = req.body ?? {};
  if (!SLOTS.includes(slot) || !isText(email, MAX_EMAIL) || !isText(password, MAX_PASSWORD)) {
    throw new AppError("Enter your email and password", 400);
  }
  const account = await connectAccount(telegramId, slot, { email, password });
  logEvent("info", "telegram.connected", { slot });
  await answer(res, account);
});

// DELETE /api/telegram/connect/:slot
export const disconnectSlot = catchAsync(async (req, res) => {
  const telegramId = telegramIdOf(req);
  if (!SLOTS.includes(req.params.slot)) throw new AppError("Nothing to disconnect", 400);
  await answer(res, await disconnect(telegramId, req.params.slot));
});
