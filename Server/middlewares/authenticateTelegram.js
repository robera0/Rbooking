// The mini app signs in with a bearer token, never a cookie. A Telegram token
// reaches only the routes listed in utils/telegramScope.js.
import { readTelegramToken } from "../service/telegramToken.js";
import { telegramMayCall } from "../utils/telegramScope.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { accountBlocked } from "../utils/accountState.js";

export const hasBearer = (req) => /^bearer\b/i.test(req.headers.authorization ?? "");

const EXPIRED = { message: "Your session has ended. Close this page and open it again from Telegram." };

// Disconnecting an account must stop its tokens at once.
export const stillConnected = async ({ telegramId, slot, id }) => {
  const field = slot === "organizer" ? "organizerUserId" : "userId";
  return Boolean(await TelegramAccount.exists({ telegramId, [field]: id }));
};

export async function authenticateTelegram(req, res, next) {
  const claims = readTelegramToken(req.headers.authorization.replace(/^bearer/i, "").trim());
  if (!claims) return res.status(401).json(EXPIRED);
  if (!telegramMayCall(claims.slot, req.method, req.originalUrl)) {
    return res.status(403).json({ message: "This is not available in Telegram. Please use paysso.et." });
  }
  try {
    if (!(await stillConnected(claims))) return res.status(401).json(EXPIRED);
    if (await accountBlocked(claims.id)) {
      return res.status(403).json({ message: "This account is suspended. Please contact Paysso support." });
    }
  } catch (error) {
    return next(error);
  }
  const { id, role, telegramId, slot } = claims;
  req.user = { id, role, telegram: { telegramId, slot } };
  return next();
}
