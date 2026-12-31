// Tokens for the mini app. Their own secret, so they are worth nothing to the
// website's cookie check or to /api/auth/google/exchange.
import jwt from "jsonwebtoken";
import { telegramConfig } from "../utils/telegramConfig.js";

const OPTIONS = { audience: "paysso-telegram", algorithm: "HS256" };

export function signTelegramToken({ userId, role, telegramId, slot }) {
  const { enabled, tokenSecret } = telegramConfig();
  if (!enabled) throw new Error("Telegram is not set up");
  return jwt.sign({ id: String(userId), role, telegramId, slot }, tokenSecret, { ...OPTIONS, expiresIn: "12h" });
}

export function readTelegramToken(token) {
  const { enabled, tokenSecret } = telegramConfig();
  if (!enabled) return null;
  try {
    const { id, role, telegramId, slot } = jwt.verify(token, tokenSecret, {
      audience: OPTIONS.audience,
      algorithms: [OPTIONS.algorithm],
    });
    return { id, role, telegramId, slot };
  } catch {
    return null;
  }
}
