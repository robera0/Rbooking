// Open to everyone. The website's small PHP files ask these for the tags of a page.
import express from "express";
import rateLimit from "express-rate-limit";
import { seoPage, seoSitemap } from "../service/seo.service.js";
import { logEvent } from "../utils/logger.js";

// All requests come from the hosting's one address, so the limit is generous.
const PER_MINUTE = 600;

const answer = (work, send) => async (req, res) => {
  try {
    send(res, await work(req));
  } catch (error) {
    logEvent("error", "seo.failed", { path: req.path, reason: error.message });
    res.status(503).json({ success: false, message: "Not available right now" });
  }
};

export function createSeoRouter({ limit = PER_MINUTE } = {}) {
  const router = express.Router();
  router.use(rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: false, legacyHeaders: false }));
  router.get("/page", answer((req) => seoPage(req.query.path), (res, page) => res.json(page)));
  router.get("/sitemap.xml", answer(seoSitemap, (res, xml) => res.type("application/xml").send(xml)));
  return router;
}
