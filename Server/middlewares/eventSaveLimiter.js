// Each save may carry ten large pictures. Generous, because the event form saves
// a draft while the organizer types. Counted per account, after signing in.
import rateLimit from "express-rate-limit";

export const eventSaveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  keyGenerator: (req) => String(req.user?.id ?? "unknown"),
  message: { success: false, message: "Too many saves, please wait a few minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});
