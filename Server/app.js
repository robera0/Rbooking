import "dotenv/config";
import { logEvent } from "./utils/logger.js";
import { captureConsole, logCrashes, logOutgoing } from "./utils/logSetup.js";
import { requestLog, resumeLogContext } from "./middlewares/requestLog.js";
import oditClient from "./service/oditClient.service.js";
import express from "express";
import mongoose from "mongoose";
import redisClient from "./config/redis.js";
import AppError from "./errors/AppError.js";
import { getLimits } from "./service/platformLimits.service.js";
import { isOriginAllowed } from "./utils/originAllowed.js";
import { shutdownOnSignal } from "./utils/shutdown.js";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import connectDB from "./config/database.js";
import eventRouter from "./routes/event.routes.js";
import ticketRouter from "./routes/ticket.routes.js";
import commentRouter from "./routes/comment.routes.js";
import wishlistRouter from "./routes/wishlist.routes.js";
import notiRouter from "./routes/notification.routes.js";
import authRouter from "./routes/auth.routes.js";
import adminSettingsRouter from "./routes/adminSettings.routes.js";
import userProfilesRouter from "./routes/profile.routes.js";
import adminRouter from "./routes/admin.routes.js";
import addonRouter from "./routes/addon.routes.js";
import cookieParser from "cookie-parser";
import { createInsightRouter } from "./routes/insight.routes.js";
import { createSeoRouter } from "./routes/seo.routes.js";
import { flush as flushInsights } from "./service/insightBuffer.service.js";
import { publicInsightSettings, startVisitPurge } from "./service/insightSettings.service.js";
import passport from "./config/googleAuth.js";
import actingRouter from "./routes/actingOrganizer.routes.js";
import SuperAdminRouter from "./routes/superAdmin.routes.js";
import ClubRouter from "./routes/club.routes.js";
import telegramRouter from "./routes/telegram.routes.js";
import appRouter from "./routes/app.routes.js";
import usherRouter from "./routes/usher.routes.js";
import { loginLimiter } from "./middlewares/loginLimiter.js";
import { queueReminders } from "./service/telegramNotify.service.js";
import { onQueued } from "./service/telegramOutbox.service.js";
import { connectBot } from "./service/telegramSetup.service.js";
import { createSender } from "./service/telegramSender.service.js";
import { telegramConfig } from "./utils/telegramConfig.js";
import session from "express-session";
import rateLimit from "express-rate-limit";
import errorHandler from "./errors/errorHandler.js";
import { expirePendingTickets } from "./utils/ticketExpiry.js";
import {
  Event,
  Concert,
  Festival,
  GenericEvent,
} from "./models/events.model.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

captureConsole();
logCrashes();
logOutgoing();
logOutgoing(oditClient);

const app = express();
const PORT = process.env.PORT || 5002;

// A sweep that is still running is not started again on top of itself.
let sweeping = false;
const sweepExpiredOrders = async () => {
  if (sweeping || mongoose.connection.readyState !== 1) return;
  sweeping = true;
  try {
    await expirePendingTickets();
  } finally {
    sweeping = false;
  }
};

// Telegram messages go out as soon as they are queued. Once a minute, reminders
// are queued and anything left over is sent.
const telegramReady = () => telegramConfig().enabled && mongoose.connection.readyState === 1;
const telegramSender = createSender({ ready: telegramReady });
let reminding = false;
const sendTelegramMessages = async () => {
  if (reminding || !telegramReady()) return;
  reminding = true;
  try {
    await queueReminders(new Date());
  } finally {
    reminding = false;
  }
  await telegramSender.wake();
};

const startServer = async () => {
  try {
    // Listen first: /api/ready says when the database is there.
    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      logEvent("info", "server.started", { port: PORT, node: process.version, env: process.env.NODE_ENV });
    });
    // Waiting tracker data is written before the database is closed.
    shutdownOnSignal(server, [() => flushInsights().then(() => mongoose.disconnect()), async () => redisClient.disconnect()]);
    await connectDB();
    startVisitPurge();
    // Release seats held by lapsed pending orders: once now, then every minute.
    sweepExpiredOrders();
    setInterval(sweepExpiredOrders, 60 * 1000).unref();
    onQueued(telegramSender.wake);
    connectBot();
    setInterval(sendTelegramMessages, 60 * 1000).unref();
  } catch (error) {
    console.error("Server failed to start:", error);
  }
};
// Two different abuse profiles:
//  - login: slow, credential-stuffing target -> tight limit
//  - scan: a busy gate must stay fast -> permissive, but still capped
const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: async () => (await getLimits()).scansPerMinute,
  message: {
    success: false,
    message: "Too many scans, please slow down.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

app.set("trust proxy", 1);
// First, so that requests rejected while being read are recorded too.
app.use(requestLog);
app.use(express.json());
app.use(resumeLogContext);
app.use(cookieParser());
app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new AppError("Not allowed by CORS", 403));
    },
    credentials: true,
    // Browser error reports carry the id of the request that failed.
    exposedHeaders: ["X-Request-Id"],
  }),
);
app.use("/assets", express.static(path.join(process.cwd(), "assets")));

// Cheap, dependency-free route so the frontend can "warm up" a sleeping/idle
// backend instance before the user submits login, instead of that delay
// happening invisibly during the login request itself. Registered after
// cors() (unlike before) so the browser's cross-subdomain fetch to this
// isn't itself blocked by CORS.
app.get("/api/health", (req, res) => res.sendStatus(200));

// The limits the website shows, as the super admin set them.
app.get("/api/config", async (req, res) => {
  const { holdMinutes, freeTicketsPerEvent, invitationMax } = await getLimits();
  const insights = await publicInsightSettings();
  res.json({ holdMinutes, freeTicketsPerEvent, invitationMax, insights });
});
// For uptime monitoring: 503 while the database cannot be reached.
app.get("/api/ready", (req, res) =>
  res.sendStatus(mongoose.connection.readyState === 1 ? 200 : 503),
);

app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use(passport.initialize());

// API answers are never reused from a browser cache, so phones never show
// stale data after something changes.
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// These call a receipt service on every request. Generous, because a venue
// or a mobile network can put many people behind one address.
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  message: { success: false, message: "Too many attempts, please wait a few minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});
const doorSaleLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 90,
  message: { success: false, message: "Too many scans, please slow down." },
  standardHeaders: true,
  legacyHeaders: false,
});
app.post("/api/auth/ticket/:userTicketId/verify", verifyLimiter);
app.post("/api/club-reservations/:id/verify", verifyLimiter);
app.post("/api/clubs/:clubId/reservations", verifyLimiter);
app.post("/api/auth/admin/door-sale", doorSaleLimiter);
app.post("/api/usher/events/:eventId/door-sale", doorSaleLimiter);
app.post("/api/auth/super_admin/door-sale", doorSaleLimiter);
app.post("/api/auth/super_admin/organizers/:adminId/act/door-sale", doorSaleLimiter);

app.use("/api/auth/login", loginLimiter);
app.use("/api/auth/super_admin/scan", scanLimiter);
app.post("/api/usher/events/:eventId/scan", scanLimiter);

// Before the routers that require a website sign-in.
app.use("/api/insights", createInsightRouter());
app.use("/api/seo", createSeoRouter());
app.use("/api/telegram", telegramRouter);
app.use("/api/app", appRouter);
app.use("/api/usher", usherRouter);
app.use("/api/auth", authRouter);

app.use("/api", eventRouter);
app.use("/api", ClubRouter);
app.use("/api", commentRouter);

app.use("/api/auth", userProfilesRouter);
app.use("/api/auth", ticketRouter);
app.use("/api/auth", wishlistRouter);
app.use("/api/auth", notiRouter);
app.use("/api/auth/admin", adminRouter);
app.use("/api/auth/admin", addonRouter);
app.use("/api/auth/admin", adminSettingsRouter);
app.use("/api/auth/super_admin", actingRouter);
app.use("/api/auth/super_admin", SuperAdminRouter);
app.use(errorHandler);
startServer();
