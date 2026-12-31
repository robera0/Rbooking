import crypto from "node:crypto";
import mongoose from "mongoose";
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { UserModel } from "../models/user.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { findOrCreateBuyer, isPlaceholderEmail } from "../service/telegramAccount.service.js";
import { signTelegramToken } from "../service/telegramToken.js";
import { getTelegramPayment } from "../service/telegramPayment.service.js";
import { handleUpdate } from "../service/telegramWebhook.service.js";
import { generateExchangeToken } from "../service/token.js";
import { checkInitData } from "../utils/telegramInitData.js";
import { eventLinkStart, telegramConfig } from "../utils/telegramConfig.js";
import { accountBlocked } from "../utils/accountState.js";
import { logEvent } from "../utils/logger.js";

const MAX_INIT_DATA = 8192;
const SLOTS = ["buyer", "organizer"];
const ROLE_OF = { buyer: "user", organizer: "admin" };
const LANGUAGES = ["en", "am"];

/** Whether the organizer in use is the one made in Telegram. */
export const isOwnOrganizer = (account) =>
  Boolean(account.ownOrganizerId) && String(account.organizerUserId) === String(account.ownOrganizerId);

// `buyer` is the email of a connected account, "" for a temporary one.
async function describeMe(account) {
  const buyer = await UserModel.findById(account.userId).select("email").lean();
  return {
    name: account.name,
    language: account.language,
    phone: account.phone,
    notifySales: account.notifySales,
    connected: {
      buyer: buyer && !isPlaceholderEmail(buyer.email) ? buyer.email : "",
      organizer: Boolean(account.organizerUserId),
    },
    madeInTelegram: isOwnOrganizer(account),
  };
}

async function slotUser(account, slot) {
  const userId = slot === "organizer" ? account.organizerUserId : account.userId;
  const user = userId && (await UserModel.findById(userId).select("role status deletedAt").lean());
  if (!user) throw new AppError("Connect your organizer account first", 403);
  // A role given later, such as super admin, never reaches Telegram.
  if (user.role !== ROLE_OF[slot]) throw new AppError("This account cannot be used in Telegram", 403);
  if (user.deletedAt || (await accountBlocked(user._id))) {
    throw new AppError("This account is suspended. Please contact Paysso support.", 403);
  }
  return user;
}

const tokenFor = (account, user, slot) =>
  signTelegramToken({ userId: user._id, role: user.role, telegramId: account.telegramId, slot });

// "" when not connected, or when that account is no longer allowed in.
async function organizerTokenFor(account) {
  if (!account.organizerUserId) return "";
  try {
    return tokenFor(account, await slotUser(account, "organizer"), "organizer");
  } catch (error) {
    if (error.statusCode !== 403) throw error;
    return "";
  }
}

/** What the page needs after signing in, connecting or disconnecting. */
export async function sessionFor(account) {
  const buyer = await slotUser(account, "buyer");
  return {
    token: tokenFor(account, buyer, "buyer"),
    organizerToken: await organizerTokenFor(account),
    me: await describeMe(account),
  };
}

export const createSession = catchAsync(async (req, res) => {
  const { initData, as = "buyer" } = req.body ?? {};
  if (typeof initData !== "string" || !initData || initData.length > MAX_INIT_DATA || !SLOTS.includes(as)) {
    throw new AppError("Open this page from Telegram", 400);
  }
  const checked = checkInitData(initData, telegramConfig().botToken);
  if (!checked.ok) {
    logEvent("warn", "telegram.launch_refused", { reason: checked.reason });
    throw new AppError("Close this page and open it again from Telegram", 401);
  }
  const account = await findOrCreateBuyer(checked.user);
  const session =
    as === "buyer"
      ? await sessionFor(account)
      : {
          token: tokenFor(account, await slotUser(account, as), as),
          me: await describeMe(account),
        };
  res.json({
    success: true,
    ...session,
    canWrite: checked.user.canMessage,
    startParam: checked.startParam ?? "",
    paymentMode: await getTelegramPayment(),
    siteUrl: telegramConfig().siteUrl,
    eventLinkStart: eventLinkStart(),
  });
});

const ownAccount = async (req) => {
  // These two answer only the mini app, never a website cookie.
  if (!req.user?.telegram) throw new AppError("Open this page from Telegram", 403);
  const account = await TelegramAccount.findOne({ telegramId: req.user.telegram.telegramId }).lean();
  if (!account) throw new AppError("Open this page from Telegram", 401);
  return account;
};

export const getMe = catchAsync(async (req, res) => {
  const account = await ownAccount(req);
  res.json({ success: true, me: await describeMe(account), paymentMode: await getTelegramPayment() });
});

const readChanges = (body) => {
  const entries = Object.entries(body ?? {});
  const valid = {
    language: (value) => LANGUAGES.includes(value),
    notifySales: (value) => typeof value === "boolean",
  };
  if (!entries.length || !entries.every(([key, value]) => Object.hasOwn(valid, key) && valid[key](value))) {
    throw new AppError("Nothing to change", 400);
  }
  return Object.fromEntries(entries);
};

export const updateMe = catchAsync(async (req, res) => {
  const { telegramId } = await ownAccount(req);
  const changes = readChanges(req.body);
  const account = await TelegramAccount.findOneAndUpdate({ telegramId }, { $set: changes }, { new: true }).lean();
  res.json({ success: true, me: await describeMe(account) });
});

// "Pay on website" mode: the seats are held, the buyer pays on paysso.et.
export const createCheckoutLink = catchAsync(async (req, res) => {
  await ownAccount(req);
  const { orderId } = req.body ?? {};
  if ((await getTelegramPayment()) !== "website") throw new AppError("Pay for this order here", 409);
  const order =
    mongoose.isValidObjectId(orderId) &&
    (await UserTicketModel.exists({ _id: orderId, userId: req.user.id, status: "pending" }));
  if (!order) throw new AppError("Order not found", 404);

  const { siteUrl } = telegramConfig();
  const path = `/tickets_home/verify/${orderId}`;
  const user = await UserModel.findById(req.user.id).select("email role").lean();
  // Only the temporary Telegram account is signed in for them. A real Paysso
  // account signs in on the website as usual.
  if (!isPlaceholderEmail(user.email)) return res.json({ success: true, url: `${siteUrl}${path}` });
  const code = generateExchangeToken({ id: user._id, email: user.email, role: user.role });
  const query = new URLSearchParams({ code, isNewUser: "false", next: path });
  res.json({ success: true, url: `${siteUrl}/google-auth?${query}` });
});

const digest = (value) => crypto.createHash("sha256").update(String(value)).digest();

export const webhook = catchAsync(async (req, res) => {
  const { webhookSecret } = telegramConfig();
  const sent = req.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!webhookSecret || !crypto.timingSafeEqual(digest(sent), digest(webhookSecret))) {
    throw new AppError("Unauthorized", 401);
  }
  try {
    await handleUpdate(req.body);
  } catch (error) {
    // Telegram would send the same update again and again.
    logEvent("error", "telegram.webhook", { reason: error.message });
  }
  res.json({ success: true });
});
