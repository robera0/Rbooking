// The accounts behind Telegram people: finding, creating, connecting an
// existing Paysso account and disconnecting it.
import crypto from "node:crypto";
import mongoose from "mongoose";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import Transaction from "../models/transaction.model.js";
import { wishlistModel } from "../models/wishlist.model.js";
import { CommentModel } from "../models/comment.model.js";
import { ReservationModel } from "../models/reservation.model.js";
import { notificationModel } from "../models/notification.model.js";
import AppError from "../errors/AppError.js";
import { comparePassword, hashPasswords } from "./password.js";
import { forgetAccount } from "../utils/accountState.js";

// `.invalid` can never receive mail.
export const PLACEHOLDER_DOMAIN = "@telegram.invalid";
export const isPlaceholderEmail = (email) => String(email ?? "").toLowerCase().endsWith(PLACEHOLDER_DOMAIN);

const displayName = (tgUser) => [tgUser.firstName, tgUser.lastName].filter(Boolean).join(" ") || "Telegram user";

const isDuplicate = (error) => error?.code === 11000;

/** Atomic on the unique telegramId, so racing requests agree on one user id. */
async function claimAccount(tgUser) {
  const upsert = () =>
    TelegramAccount.findOneAndUpdate(
      { telegramId: tgUser.id },
      {
        $set: { name: displayName(tgUser), ...(tgUser.canMessage && { canMessage: true }) },
        $setOnInsert: {
          userId: new mongoose.Types.ObjectId(),
          language: tgUser.language,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
  try {
    return await upsert();
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    return upsert();
  }
}

// The user is created under the id the account already holds, never adopted by
// email: someone else may have signed up with the placeholder address.
async function ensureUser(userId, telegramId) {
  if (await UserModel.exists({ _id: userId })) return;
  const create = (email) =>
    UserModel.create({
      _id: userId,
      email,
      // Not a password hash, so no password can ever match it.
      password: crypto.randomBytes(32).toString("hex"),
      role: "user",
      isProfileComplete: true,
    });
  try {
    await create(`tg-${telegramId}${PLACEHOLDER_DOMAIN}`);
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    if (await UserModel.exists({ _id: userId })) return;
    await create(`tg-${telegramId}-${crypto.randomBytes(6).toString("hex")}${PLACEHOLDER_DOMAIN}`).catch((again) => {
      if (!isDuplicate(again)) throw again;
    });
  }
}

export async function findOrCreateBuyer(tgUser) {
  const claimed = await claimAccount(tgUser);
  const account = await finishRetiring(claimed);
  await ensureUser(account.userId, account.telegramId);
  // So organizers see a name, not an empty row.
  await ProfileModel.updateOne(
    { userId: account.userId },
    { $setOnInsert: { userId: account.userId, fullName: account.name } },
    { upsert: true },
  ).catch((error) => {
    if (!isDuplicate(error)) throw error;
  });
  return account;
}

// Buyers only: an organizer made in Telegram has a placeholder email too, and
// must never be emptied into another account.
const isTemporary = async (userId) => {
  const user = await UserModel.findById(userId).select("email role").lean();
  return Boolean(user) && user.role === "user" && isPlaceholderEmail(user.email);
};

async function moveWishlist(from, to) {
  const source = await wishlistModel.findOne({ userId: from }).lean();
  if (!source) return;
  const target = await wishlistModel.findOne({ userId: to }).lean();
  if (!target) return wishlistModel.updateOne({ _id: source._id }, { $set: { userId: to } });
  const saved = new Set(target.items.map((item) => String(item.eventId)));
  const extra = source.items.filter((item) => !saved.has(String(item.eventId)));
  await wishlistModel.updateOne({ _id: target._id }, { $push: { items: { $each: extra } } });
  await wishlistModel.deleteOne({ _id: source._id });
}

// Each person has one list, so two lists become one. Skipping entries that are
// already there makes a repeated run harmless.
async function moveNotifications(from, to) {
  const source = await notificationModel.findOne({ userId: from }).lean();
  if (!source) return;
  const target = await notificationModel.findOne({ userId: to }).select("notifications._id").lean();
  if (!target) return notificationModel.updateOne({ _id: source._id }, { $set: { userId: to } });
  const present = new Set(target.notifications.map((item) => String(item._id)));
  const extra = source.notifications.filter((item) => !present.has(String(item._id)));
  await notificationModel.updateOne(
    { _id: target._id },
    { $push: { notifications: { $each: extra, $sort: { createdAt: -1 } } } },
  );
  await notificationModel.deleteOne({ _id: source._id });
}

// The profile goes along only when the real account has none of its own.
async function moveProfile(from, to) {
  const source = await ProfileModel.findOne({ userId: from }).select("_id").lean();
  if (!source) return;
  const target = await ProfileModel.findOne({ userId: to }).select("_id").lean();
  if (!target) return ProfileModel.updateOne({ _id: source._id }, { $set: { userId: to } });
  await CommentModel.updateMany({ userProfile: source._id }, { $set: { userProfile: target._id } });
}

/**
 * Moves what a temporary Telegram user owns to a real account and returns the
 * number of orders moved. Safe to run again. A real account is never emptied.
 * A new collection that stores a buyer's user id must be added here.
 */
export async function moveOrders(fromUserId, toUserId) {
  if (String(fromUserId) === String(toUserId) || !(await isTemporary(fromUserId))) return 0;
  const from = new mongoose.Types.ObjectId(String(fromUserId));
  const to = new mongoose.Types.ObjectId(String(toUserId));
  const orders = await UserTicketModel.updateMany({ userId: from }, { $set: { userId: to } });
  await Transaction.updateMany({ user: from }, { $set: { user: to } });
  await ReservationModel.updateMany({ user: from }, { $set: { user: to } });
  await CommentModel.updateMany({ userId: from }, { $set: { userId: to } });
  await CommentModel.updateMany({ likes: from }, { $addToSet: { likes: to } });
  await CommentModel.updateMany({ likes: from }, { $pull: { likes: from } });
  await moveNotifications(from, to);
  await moveWishlist(from, to);
  await moveProfile(from, to);
  return orders.modifiedCount;
}

/** Empties and soft-deletes the temporary user an account has moved on from. */
export async function finishRetiring(account) {
  const { retiring, ...rest } = account;
  if (!retiring) return account;
  if (await isTemporary(retiring)) {
    await moveOrders(retiring, account.userId);
    await UserModel.updateOne({ _id: retiring, deletedAt: null }, { $set: { deletedAt: new Date() } });
    forgetAccount(retiring);
  }
  await TelegramAccount.updateOne({ _id: account._id, retiring }, { $unset: { retiring: "" } });
  return rest;
}

const WRONG = "Wrong email or password";
// Compared against when there is no password to check, so both take as long.
let decoy;

export async function checkCredentials(email, password) {
  const user = await UserModel.findOne({ email: email.trim().toLowerCase() })
    .select("email password role status deletedAt")
    .lean();
  const usable = Boolean(user?.password?.startsWith("$2")) && !isPlaceholderEmail(user.email);
  decoy ??= hashPasswords(crypto.randomBytes(16).toString("hex"));
  const matches = await comparePassword(password, usable ? user.password : await decoy);
  if (!usable || !matches) throw new AppError(WRONG, 401);
  if (user.deletedAt || (user.status && user.status !== "active")) {
    throw new AppError("This account is suspended. Please contact Paysso support.", 403);
  }
  return user;
}

const ROLE_OF = { buyer: "user", organizer: "admin" };
const WRONG_ROLE = {
  buyer: "That is not a ticket buyer's account. Use “Connect organizer account” for an organizer.",
  organizer: "That is not an organizer account.",
};
const TAKEN = "That account is already connected to another Telegram account.";

async function connectBuyer(account, userId) {
  if (String(account.userId) === String(userId)) return account;
  const elsewhere = await TelegramAccount.exists({ userId, telegramId: { $ne: account.telegramId } });
  if (elsewhere) throw new AppError(TAKEN, 409);
  const temporary = await isTemporary(account.userId);
  if (temporary) await moveOrders(account.userId, userId);
  try {
    const next = await TelegramAccount.findOneAndUpdate(
      { _id: account._id },
      { $set: { userId, ...(temporary && { retiring: account.userId }) } },
      { new: true },
    ).lean();
    // Once more, for anything bought while the first pass ran.
    return await finishRetiring(next);
  } catch (error) {
    if (isDuplicate(error)) throw new AppError(TAKEN, 409);
    throw error;
  }
}

export async function connectAccount(telegramId, slot, { email, password }) {
  const account = await TelegramAccount.findOne({ telegramId }).lean();
  if (!account) throw new AppError("Open this page from Telegram", 401);
  const user = await checkCredentials(email, password);
  if (user.role !== ROLE_OF[slot]) throw new AppError(WRONG_ROLE[slot], 409);
  forgetAccount(user._id);
  if (slot === "buyer") return connectBuyer(account, user._id);
  return TelegramAccount.findOneAndUpdate({ _id: account._id }, { $set: { organizerUserId: user._id } }, { new: true }).lean();
}

// An imported account gives way to the one made in Telegram, which itself stays:
// its events would otherwise have no owner.
async function disconnectOrganizer(account) {
  const { organizerUserId: current, ownOrganizerId: own } = account;
  if (own && String(current) === String(own)) {
    throw new AppError("The organizer account made in Telegram cannot be disconnected.", 400);
  }
  const change = own ? { $set: { organizerUserId: own } } : { $unset: { organizerUserId: "" } };
  return TelegramAccount.findOneAndUpdate({ _id: account._id }, change, { new: true }).lean();
}

async function giveTemporaryBuyer(account) {
  const userId = new mongoose.Types.ObjectId();
  const next = await TelegramAccount.findOneAndUpdate({ _id: account._id }, { $set: { userId } }, { new: true }).lean();
  await ensureUser(userId, account.telegramId);
  await ProfileModel.create({ userId, fullName: next.name });
  return next;
}

export async function disconnect(telegramId, slot) {
  const account = await TelegramAccount.findOne({ telegramId }).lean();
  if (!account) throw new AppError("Open this page from Telegram", 401);
  if (slot === "organizer") return disconnectOrganizer(account);
  // Already a temporary account: there is nothing to disconnect.
  if (await isTemporary(account.userId)) return account;
  return giveTemporaryBuyer(account);
}

/**
 * After a new password: whoever connected this account in Telegram must
 * connect it again. An account made in Telegram has no password and stays.
 */
export async function endTelegramAccess(userId) {
  const asOrganizer = await TelegramAccount.find({ organizerUserId: userId, ownOrganizerId: { $ne: userId } }).lean();
  await Promise.all(asOrganizer.map(disconnectOrganizer));
  if (await isTemporary(userId)) return;
  const asBuyer = await TelegramAccount.find({ userId }).lean();
  await Promise.all(asBuyer.map(giveTemporaryBuyer));
}
