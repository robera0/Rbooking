// Signing gate staff in and out, and finding who a token belongs to.
import crypto from "node:crypto";
import AppError from "../errors/AppError.js";
import { Usher } from "../models/usher.model.js";
import { UsherSession } from "../models/usherSession.model.js";
import { cleanUsername } from "../utils/usherCredentials.js";
import { comparePassword, hashPasswords } from "./password.js";

// Long enough for a night at the gate, short enough for a borrowed phone.
export const USHER_SESSION_MS = 24 * 60 * 60 * 1000;
const TOKEN = /^ush_[A-Za-z0-9_-]{43}$/;
const MAX_PASSWORD = 100;

const hashOf = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Compared when the username is unknown, so both answers take as long.
let decoy;
const decoyHash = () => (decoy ??= hashPasswords(crypto.randomBytes(16).toString("hex")));

export async function signInUsher({ username, password }, now = new Date()) {
  const name = cleanUsername(username);
  const typed = typeof password === "string" ? password.trim().slice(0, MAX_PASSWORD) : "";
  if (!name || !typed) throw new AppError("Wrong username or password", 401);
  const usher = await Usher.findOne({ username: name }).select("+password").lean();
  const right = await comparePassword(typed, usher?.password ?? (await decoyHash()));
  if (!usher || !right) throw new AppError("Wrong username or password", 401);
  if (!usher.active) throw new AppError("This account is turned off. Please ask Paysso.", 403);

  const token = `ush_${crypto.randomBytes(32).toString("base64url")}`;
  await UsherSession.create({
    tokenHash: hashOf(token),
    usherId: usher._id,
    // From the same read as the password that was checked.
    version: usher.sessionVersion ?? 0,
    createdAt: now,
    expiresAt: new Date(now.getTime() + USHER_SESSION_MS),
  });
  await Usher.updateOne({ _id: usher._id }, { $set: { lastLoginAt: now } });
  return { token, usher };
}

/** The account is read every time, so turning it off or changing its events counts at once. */
export async function readUsherToken(token, now = new Date()) {
  if (typeof token !== "string" || !TOKEN.test(token)) return null;
  const session = await UsherSession.findOne({ tokenHash: hashOf(token), expiresAt: { $gt: now } }).lean();
  if (!session) return null;
  const usher = await Usher.findOne({ _id: session.usherId, active: true }).lean();
  const current = usher && (usher.sessionVersion ?? 0) === session.version;
  return current ? { session, usher } : null;
}

export const endUsherSession = (sessionId) => UsherSession.deleteOne({ _id: sessionId });
export const endUsherSessions = (usherId) => UsherSession.deleteMany({ usherId });
