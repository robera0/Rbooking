// The organizer account a Telegram person makes without signing up: an ordinary
// admin user and profile, kept apart from the user they buy with.
import crypto from "node:crypto";
import mongoose from "mongoose";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { UserModel } from "../models/user.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import AppError from "../errors/AppError.js";
import { accountIsSuspended } from "../utils/accountState.js";
import { PLACEHOLDER_DOMAIN } from "./telegramAccount.service.js";

const isDuplicate = (error) => error?.code === 11000;
const ignoreDuplicate = (error) => {
  if (!isDuplicate(error)) throw error;
};

/** The id is claimed before anything is made under it, so racing calls agree. */
async function claimOwnId(telegramId) {
  await TelegramAccount.updateOne(
    { telegramId, ownOrganizerId: null },
    { $set: { ownOrganizerId: new mongoose.Types.ObjectId() } },
  );
  const account = await TelegramAccount.findOne({ telegramId }).lean();
  if (!account) throw new AppError("Open this page from Telegram", 401);
  return account;
}

// Created under the claimed id, never adopted by email: someone else may have
// signed up with the placeholder address.
async function ensureOrganizerUser(userId, telegramId) {
  if (await UserModel.exists({ _id: userId })) return;
  const create = (suffix) =>
    UserModel.create({
      _id: userId,
      email: `tg-org-${telegramId}${suffix}${PLACEHOLDER_DOMAIN}`,
      // Not a password hash, so no password can ever match it.
      password: crypto.randomBytes(32).toString("hex"),
      role: "admin",
      isProfileComplete: true,
    });
  try {
    await create("");
  } catch (error) {
    ignoreDuplicate(error);
    if (await UserModel.exists({ _id: userId })) return;
    await create(`-${crypto.randomBytes(6).toString("hex")}`).catch(ignoreDuplicate);
  }
}

async function ensureProfile(userId, account, { organizationName, phone }) {
  if (await AdminProfile.exists({ userId })) return;
  const user = await UserModel.findById(userId).select("email").lean();
  const [firstName, ...rest] = account.name.split(" ");
  await AdminProfile.create({
    userId,
    firstName,
    lastName: rest.join(" ") || firstName,
    phone,
    email: user.email,
    organizationName,
  }).catch(ignoreDuplicate);
}

/**
 * Makes the person's organizer account, or switches back to it. Safe to repeat:
 * a run that stopped halfway is completed by the next one.
 */
export async function createOwnOrganizer(telegramId, details) {
  const account = await claimOwnId(telegramId);
  const userId = account.ownOrganizerId;
  if (await accountIsSuspended(userId)) {
    throw new AppError("This account is suspended. Please contact Paysso support.", 403);
  }
  await ensureOrganizerUser(userId, telegramId);
  await ensureProfile(userId, account, details);
  return TelegramAccount.findOneAndUpdate(
    { _id: account._id },
    { $set: { organizerUserId: userId } },
    { new: true },
  ).lean();
}
