// For /api/usher only. The token of a gate phone is never accepted anywhere else.
import { readUsherToken } from "../service/usherSession.service.js";
import { bearerValue } from "./authenticateApp.js";

const ENDED = { success: false, message: "Your session has ended. Please sign in again." };

export async function authenticateUsher(req, res, next) {
  try {
    const found = await readUsherToken(bearerValue(req));
    if (!found) return res.status(401).json(ENDED);
    const { usher, session } = found;
    // `email` is what the activity log and the scan list show as who did it.
    req.user = { id: String(usher._id), role: "usher", email: usher.username };
    req.usher = { ...usher, sessionId: session._id };
    return next();
  } catch (error) {
    return next(error);
  }
}
