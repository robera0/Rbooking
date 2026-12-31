// Decides whether a batch is counted, who sent it and which orders it may claim.
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { isBot } from "../utils/insightClean.js";
import { readTelegramToken } from "./telegramToken.js";
import { isAppToken, readAppToken } from "./appSession.service.js";
import { stillConnected } from "../middlewares/authenticateTelegram.js";
import { accountBlocked } from "../utils/accountState.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { parseBatch } from "./insightCollect.service.js";
import { addToBuffer, dropVisitor } from "./insightBuffer.service.js";
import { getInsightSettings } from "./insightSettings.service.js";
import { admit } from "./insightBudget.service.js";
import { isForgottenHere, markForgotten } from "./insightForgotten.service.js";
import { INSIGHT_LIMITS } from "../utils/insightLimits.js";

const bearerOf = (req, body) => {
  const header = req.headers.authorization ?? "";
  if (/^bearer\b/i.test(header)) return header.replace(/^bearer/i, "").trim();
  return typeof body?.auth === "string" ? body.auth.replace(/^bearer\s+/i, "").trim() : "";
};

// Any failure means "a visitor we do not know", never an error.
async function viewer(req, body) {
  try {
    const bearer = bearerOf(req, body);
    // The app's token is only used to know who this is; it is not kept.
    if (isAppToken(bearer)) {
      const { problem, session, user } = await readAppToken(bearer);
      return problem ? null : { id: String(session.userId), role: user.role };
    }
    if (bearer) {
      const claims = readTelegramToken(bearer);
      if (!claims || !(await stillConnected(claims)) || (await accountBlocked(claims.id))) return null;
      return { id: claims.id, role: claims.role };
    }
    const token = req.cookies?.accessToken;
    if (!token) return null;
    const { id, role } = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET);
    return { id, role };
  } catch {
    return null;
  }
}

// An order counts for a visit only when the signed-in person bought it.
async function ownOrders(userId, claims) {
  if (!userId || !claims.length) return [];
  const mine = await UserTicketModel.find({ _id: { $in: claims }, userId }).select("_id").lean();
  return mine.map((order) => String(order._id));
}

export async function acceptBatch(req, body) {
  if (isBot(req.headers["user-agent"])) return;
  if (!(await getInsightSettings()).on) return;
  const who = await viewer(req, body);
  if (who?.role === "super_admin") return;
  const parsed = parseBatch(body);
  if (!parsed || isForgottenHere(parsed.visit.visitorId)) return;
  const userId = mongoose.isValidObjectId(who?.id) ? String(who.id) : undefined;
  const allowed = admit(parsed, { address: req.ip ?? "", signedIn: Boolean(userId), now: new Date() });
  if (!allowed) return;
  const orders = await ownOrders(userId, allowed.orderClaims);
  const visit = { ...allowed.visit, orders, ...(userId && { userId, role: who.role }) };
  addToBuffer({ ...allowed, visit });
}

async function removeVisits(visitorId) {
  await dropVisitor(visitorId);
  await InsightVisit.deleteMany({ visitorId });
}

/** "No thanks": removes this visitor's visits. Counters hold nothing personal. */
export async function forgetVisitor(visitorId, { againMs = INSIGHT_LIMITS.forgetAgainMs } = {}) {
  await markForgotten(visitorId);
  await removeVisits(visitorId);
  // A write another process had already started may land after the first pass.
  setTimeout(() => {
    removeVisits(visitorId).catch((error) => console.error("Could not remove visits again:", error.message));
  }, againMs).unref();
}
