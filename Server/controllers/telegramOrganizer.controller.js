import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { createOwnOrganizer } from "../service/telegramOrganizer.service.js";
import { changeOrganizerDetails, describeOrganizer } from "../service/organizerDetails.service.js";
import { savePaymentAccounts } from "../service/savePaymentAccounts.service.js";
import { getTelegramPayment } from "../service/telegramPayment.service.js";
import { readNewOrganizer, readOrganizerChanges, readPaymentAccounts } from "../utils/organizerInput.js";
import { logEvent } from "../utils/logger.js";
import { isOwnOrganizer, sessionFor } from "./telegram.controller.js";

const telegramOf = (req, slot) => {
  const { telegram } = req.user ?? {};
  if (telegram?.slot !== slot) throw new AppError("Open this page from Telegram", 403);
  return telegram;
};

const accountOf = async (req) => {
  const { telegramId } = telegramOf(req, "organizer");
  const account = await TelegramAccount.findOne({ telegramId }).lean();
  if (!account) throw new AppError("Open this page from Telegram", 401);
  return account;
};

// Several people, such as door staff, can be connected to an imported account,
// so only the account made in Telegram is changed from here.
const ownAccountOf = async (req) => {
  const account = await accountOf(req);
  if (!isOwnOrganizer(account)) throw new AppError("This is an account from paysso.et. Change it on paysso.et.", 403);
  return account;
};

const answerOrganizer = async (req, res, account) => {
  const own = isOwnOrganizer(account);
  res.json({ success: true, organizer: await describeOrganizer(req.user.id, { editable: own, needsApproval: own }) });
};

// POST /api/telegram/organizer
export const createOrganizerAccount = catchAsync(async (req, res) => {
  const { telegramId } = telegramOf(req, "buyer");
  const account = await createOwnOrganizer(telegramId, readNewOrganizer(req.body));
  logEvent("info", "telegram.organizer_ready", {});
  res.json({ success: true, ...(await sessionFor(account)), paymentMode: await getTelegramPayment() });
});

// GET /api/telegram/organizer
export const getOrganizer = catchAsync(async (req, res) => answerOrganizer(req, res, await accountOf(req)));

// PATCH /api/telegram/organizer
export const updateOrganizer = catchAsync(async (req, res) => {
  const account = await ownAccountOf(req);
  const changes = readOrganizerChanges(req.body);
  await changeOrganizerDetails(req, req.user.id, changes, "Organizer details changed in Telegram");
  await answerOrganizer(req, res, account);
});

// PUT /api/telegram/organizer/payment
export const updateOrganizerPayment = catchAsync(async (req, res) => {
  const account = await ownAccountOf(req);
  const problem = await savePaymentAccounts(req, req.user.id, readPaymentAccounts(req.body));
  if (problem) throw new AppError(problem, 400);
  await answerOrganizer(req, res, account);
});
