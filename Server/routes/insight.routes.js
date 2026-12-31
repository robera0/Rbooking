// Open to everyone, signed in or not. See service/insightCollect.service.js
// for the body the tracker sends.
import express from "express";
import rateLimit from "express-rate-limit";
import { collect, forget, readJson } from "../controllers/insight.controller.js";
import { MAX_BYTES } from "../service/insightCollect.service.js";
import { INSIGHT_LIMITS } from "../utils/insightLimits.js";

const limiter = (limit, options) =>
  rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: false, legacyHeaders: false, ...options });
const drop = (_req, res) => res.sendStatus(204);
const text = express.text({ type: "text/plain", limit: MAX_BYTES });

export function createInsightRouter() {
  const router = express.Router();
  // Many phones share one address in Ethiopia.
  const byAddress = limiter(600, { handler: drop });
  const byVisit = limiter(40, {
    handler: drop,
    keyGenerator: (req) => String(req.insight?.visitId ?? "none").slice(0, 36),
  });
  router.post("/collect", byAddress, text, readJson, byVisit, collect);
  router.post("/forget", limiter(INSIGHT_LIMITS.forgetPerMinute), text, (req, res, next) => (typeof req.body === "string" ? readJson(req, res, next) : next()), forget);
  // A batch that is too large or unreadable is dropped quietly. "Forget" says so.
  router.use((error, req, res, next) => (req.path === "/collect" && error.status < 500 ? res.sendStatus(204) : next(error)));
  return router;
}
