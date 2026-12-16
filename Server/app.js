import "dotenv/config";
import { logEvent } from "./utils/logger.js";
import { captureConsole, logCrashes, logOutgoing } from "./utils/logSetup.js";
import { requestLog, resumeLogContext } from "./middlewares/requestLog.js";
import oditClient from "./service/oditClient.service.js";
import express from "express";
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
import passport from "./config/googleAuth.js";
import SuperAdminRouter from "./routes/superAdmin.routes.js";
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

//connect the db
const startServer = async () => {
  try {
    await connectDB();
    // Release seats held by lapsed pending orders: once now, then every minute.
    expirePendingTickets();
    setInterval(expirePendingTickets, 60 * 1000).unref();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      logEvent("info", "server.started", { port: PORT, node: process.version, env: process.env.NODE_ENV });
    });
  } catch (error) {
    console.error("Server failed to start:", error);
  }
};
// Two different abuse profiles:
//  - login: slow, credential-stuffing target -> tight limit
//  - scan: a busy gate must stay fast -> permissive, but still capped
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    message: "Too many login attempts, please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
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
    origin: function (origin, callback) {
      const allowedOrigins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5180",
        "http://127.0.0.1:5180",
        "https://paysso.netlify.app",
        "https://paysso.et",
        "https://www.paysso.et",
        // Extra frontends (e.g. the super admin app), comma separated.
        ...(process.env.CORS_EXTRA_ORIGINS || "")
          .split(",")
          .map((o) => o.trim())
          .filter(Boolean),
      ];

      // Allow requests with no origin (like mobile apps or curl requests)
      // Also allow any local network IPs for mobile testing (e.g., http://192.168...)
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        origin.startsWith("http://192.168.") ||
        origin.startsWith("http://10.")
      ) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  }),
);
app.use("/assets", express.static(path.join(process.cwd(), "assets")));

// Cheap, dependency-free route so the frontend can "warm up" a sleeping/idle
// backend instance before the user submits login, instead of that delay
// happening invisibly during the login request itself. Registered after
// cors() (unlike before) so the browser's cross-subdomain fetch to this
// isn't itself blocked by CORS.
app.get("/api/health", (req, res) => res.sendStatus(200));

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
app.post("/api/auth/admin/door-sale", doorSaleLimiter);
app.post("/api/auth/super_admin/door-sale", doorSaleLimiter);

app.use("/api/auth/login", loginLimiter);
app.use("/api/auth/super_admin/scan", scanLimiter);

app.use("/api/auth", authRouter);

app.use("/api", eventRouter);
app.use("/api", commentRouter);

app.use("/api/auth", userProfilesRouter);
app.use("/api/auth", ticketRouter);
app.use("/api/auth", wishlistRouter);
app.use("/api/auth", notiRouter);
app.use("/api/auth/admin", adminRouter);
app.use("/api/auth/admin", addonRouter);
app.use("/api/auth/admin", adminSettingsRouter);
app.use("/api/auth/super_admin", SuperAdminRouter);
app.use(errorHandler);
startServer();
