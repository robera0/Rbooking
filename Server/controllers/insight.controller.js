// The two open routes the tracker calls.
import { acceptBatch, forgetVisitor } from "../service/insightAccept.service.js";
import { MAX_BYTES } from "../service/insightCollect.service.js";
import { isUuid } from "../utils/insightClean.js";

export const readJson = (req, _res, next) => {
  try {
    req.insight = typeof req.body === "string" && Buffer.byteLength(req.body) <= MAX_BYTES ? JSON.parse(req.body) : undefined;
  } catch {
    req.insight = undefined;
  }
  // Nothing after this point (the error log included) should see the token.
  req.body = undefined;
  next();
};

// Always 204: a browser has nothing to do with the answer.
export async function collect(req, res) {
  try {
    if (req.insight) await acceptBatch(req, req.insight);
  } catch (error) {
    console.error("Insights batch failed:", error.message);
  }
  res.sendStatus(204);
}

// 204 means deleted, so the browser asks again after anything else.
export async function forget(req, res, next) {
  const visitorId = req.insight?.visitorId ?? req.body?.visitorId;
  if (!isUuid(visitorId)) return res.sendStatus(400);
  try {
    await forgetVisitor(visitorId);
    return res.sendStatus(204);
  } catch (error) {
    return next(error);
  }
}
