// The phone app signs in with its own bearer token, never a cookie. It reaches
// only the routes listed in utils/appScope.js.
import { extendAppSession, isAppToken, readAppToken } from "../service/appSession.service.js";
import { appMayCall } from "../utils/appScope.js";

const ENDED = { success: false, message: "Your session has ended. Please sign in again." };
const BLOCKED = { success: false, message: "This account is suspended. Please contact Paysso support." };
const CLOSED = { success: false, message: "This is not available in the app. Please use paysso.et." };

export const bearerValue = (req) => (req.headers.authorization ?? "").replace(/^bearer/i, "").trim();

export async function authenticateApp(req, res, next) {
  // Already checked: some routes sit behind the check twice. Only server code sets this.
  if (req.user?.app) return next();
  try {
    const { problem, session, user } = await readAppToken(bearerValue(req));
    if (problem === "blocked") return res.status(403).json(BLOCKED);
    if (problem) return res.status(401).json(ENDED);
    if (!appMayCall(session.slot, req.method, req.originalUrl)) return res.status(403).json(CLOSED);
    await extendAppSession(session);
    req.user = {
      id: String(session.userId),
      role: user.role,
      app: { slot: session.slot, sessionId: String(session._id) },
    };
  } catch (error) {
    return next(error);
  }
  return next();
}

// For /api/app: nothing but an app token, so a website cookie never acts there.
export function requireApp(req, res, next) {
  const bearer = /^bearer\b/i.test(req.headers.authorization ?? "") && isAppToken(bearerValue(req));
  return bearer ? authenticateApp(req, res, next) : res.status(401).json(ENDED);
}
