import express from "express";
import rateLimit from "express-rate-limit";
import {
  createCheckoutLink,
  createSession,
  getMe,
  updateMe,
  webhook,
} from "../controllers/telegram.controller.js";
import { connect, disconnectSlot } from "../controllers/telegramConnect.controller.js";
import {
  createOrganizerAccount,
  getOrganizer,
  updateOrganizer,
  updateOrganizerPayment,
} from "../controllers/telegramOrganizer.controller.js";
import { shareEvent } from "../controllers/telegramShare.controller.js";
import { getLimits } from "../service/platformLimits.service.js";
import { authenticateTokenMiddleware } from "../middlewares/authenticateToken.js";
import { telegramConfig } from "../utils/telegramConfig.js";

const telegramRouter = express.Router();

// Without a bot token the feature does not exist.
telegramRouter.use((_req, res, next) => (telegramConfig().enabled ? next() : res.sendStatus(404)));

// Generous: a mobile network can put many people behind one address.
const limiter = (limit, options) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    ...options,
    message: { success: false, message: "Too many attempts, please wait a few minutes." },
    standardHeaders: true,
    legacyHeaders: false,
  });
const signInLimiter = limiter(300);
const accountLimiter = limiter(600);
// Takes a password, so it is held to the same limit as website login.
const connectLimiter = limiter(async () => (await getLimits()).loginAttempts);

// Counted per Telegram person, so it is only reached once they are known.
const organizerLimiter = limiter(20, {
  keyGenerator: (req) => req.user?.telegram?.telegramId ?? "unknown",
});

telegramRouter.post("/session", signInLimiter, createSession);
telegramRouter.get("/me", accountLimiter, authenticateTokenMiddleware, getMe);
telegramRouter.patch("/me", accountLimiter, authenticateTokenMiddleware, updateMe);
telegramRouter.post("/checkout-link", accountLimiter, authenticateTokenMiddleware, createCheckoutLink);
telegramRouter.post("/connect", connectLimiter, authenticateTokenMiddleware, connect);
telegramRouter.delete("/connect/:slot", accountLimiter, authenticateTokenMiddleware, disconnectSlot);
telegramRouter.post("/events/:eventId/share", accountLimiter, authenticateTokenMiddleware, shareEvent);
telegramRouter.post("/organizer", accountLimiter, authenticateTokenMiddleware, organizerLimiter, createOrganizerAccount);
telegramRouter.get("/organizer", accountLimiter, authenticateTokenMiddleware, getOrganizer);
telegramRouter.patch("/organizer", accountLimiter, authenticateTokenMiddleware, updateOrganizer);
telegramRouter.put("/organizer/payment", accountLimiter, authenticateTokenMiddleware, updateOrganizerPayment);
// Protected by Telegram's secret header, not by a limit: Telegram sends it all.
telegramRouter.post("/webhook", webhook);

export default telegramRouter;
