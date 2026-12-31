// Tokens of the phone app: made, found, extended and ended here.
import crypto from "node:crypto";
import mongoose from "mongoose";
import { AppSession } from "../models/appSession.model.js";
import { UserModel } from "../models/user.model.js";

export const APP_SLOTS = ["buyer", "organizer"];
export const ROLE_OF_SLOT = { buyer: "user", organizer: "admin" };
export const MAX_APP_SESSIONS = 10;

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = 90 * DAY_MS;
const TOKEN = /^app_[A-Za-z0-9_-]{43}$/;

export const isAppToken = (value) => typeof value === "string" && value.startsWith("app_");

const hashOf = (token) => crypto.createHash("sha256").update(token).digest("hex");

// The least recently used go first.
async function dropOldest(userId, slot) {
  const extra = await AppSession.find({ userId, slot })
    .sort({ lastUsedAt: -1, _id: -1 })
    .skip(MAX_APP_SESSIONS)
    .select("_id")
    .lean();
  if (extra.length) await AppSession.deleteMany({ _id: { $in: extra.map((s) => s._id) } });
}

/** A new token, shown this once. */
export async function startAppSession(userId, slot, now = new Date()) {
  const token = `app_${crypto.randomBytes(32).toString("base64url")}`;
  await AppSession.create({
    tokenHash: hashOf(token),
    userId,
    slot,
    createdAt: now,
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + KEEP_MS),
  });
  await dropOldest(userId, slot);
  return token;
}

/**
 * Who a token belongs to. `problem` is "", "ended" or "blocked". The user is read
 * every time, so a suspension or a changed role counts at once.
 */
export async function readAppToken(token, now = new Date()) {
  const session =
    TOKEN.test(token) && (await AppSession.findOne({ tokenHash: hashOf(token), expiresAt: { $gt: now } }).lean());
  if (!session) return { problem: "ended" };
  const user = await UserModel.findById(session.userId).select("role status deletedAt").lean();
  if (!user) return { problem: "ended" };
  if (user.deletedAt || (user.status && user.status !== "active")) return { problem: "blocked" };
  if (user.role !== ROLE_OF_SLOT[session.slot]) return { problem: "ended" };
  return { problem: "", session, user };
}

/** Used again: good for another 90 days. Written at most once a day. */
export async function extendAppSession(session, now = new Date()) {
  if (now - session.lastUsedAt < DAY_MS) return;
  await AppSession.updateOne(
    { _id: session._id },
    { $set: { lastUsedAt: now, expiresAt: new Date(now.getTime() + KEEP_MS) } },
  );
}

export const endAppSession = (sessionId) => AppSession.deleteOne({ _id: sessionId });

/** Signs these accounts out of every phone. */
export async function endAppSessions(userIds) {
  const ids = [userIds].flat().filter((id) => mongoose.isValidObjectId(id));
  if (ids.length) await AppSession.deleteMany({ userId: { $in: ids } });
}
