// The routes a phone app request can meet, mounted in the order app.js mounts
// them, with stand-ins so nothing leaves the computer.
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import request from "supertest";
import jwt from "jsonwebtoken";
import { useTelegramEnv } from "./telegramFixtures.js";

useTelegramEnv();
// Set before anything reads .env, which never overrides these.
Object.assign(process.env, {
  GOOGLE_CLIENT_ID: "test-id",
  GOOGLE_CLIENT_SECRET: "test-secret",
  GOOGLE_CALLBACK_URL: "http://127.0.0.1/callback",
  REDIS_URL: "redis://127.0.0.1:1",
  NODE_ENV: "",
});

const load = async (name) => (await import(`../../routes/${name}.routes.js`)).default;
const { createInsightRouter } = await import("../../routes/insight.routes.js");
const { default: errorHandler } = await import("../../errors/errorHandler.js");
const { isOriginAllowed } = await import("../../utils/originAllowed.js");
const { imageUploader } = await import("../../liberary/index.js");
const { default: redisClient } = await import("../../config/redis.js");
const { default: oditClient } = await import("../../service/oditClient.service.js");

imageUploader.uploadMultipleImage = async (paths) => paths.map((_, i) => `https://pictures.test/${i}.jpg`);

export const routers = {
  app: await load("app"),
  usher: await load("usher"),
  telegram: await load("telegram"),
  auth: await load("auth"),
  event: await load("event"),
  club: await load("club"),
  comment: await load("comment"),
  profile: await load("profile"),
  ticket: await load("ticket"),
  wishlist: await load("wishlist"),
  notification: await load("notification"),
  admin: await load("admin"),
  addon: await load("addon"),
  adminSettings: await load("adminSettings"),
  acting: await load("actingOrganizer"),
  superAdmin: await load("superAdmin"),
};

export const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(cors({ origin: (origin, cb) => cb(null, isOriginAllowed(origin, "", true)), credentials: true }));
app.use("/api/insights", createInsightRouter());
app.use("/api/telegram", routers.telegram);
app.use("/api/app", routers.app);
app.use("/api/usher", routers.usher);
app.use("/api/auth", routers.auth);
app.use("/api", routers.event);
app.use("/api", routers.club);
app.use("/api", routers.comment);
app.use("/api/auth", routers.profile);
app.use("/api/auth", routers.ticket);
app.use("/api/auth", routers.wishlist);
app.use("/api/auth", routers.notification);
app.use("/api/auth/admin", routers.admin);
app.use("/api/auth/admin", routers.addon);
app.use("/api/auth/admin", routers.adminSettings);
app.use("/api/auth/super_admin", routers.acting);
app.use("/api/auth/super_admin", routers.superAdmin);
app.use(errorHandler);

/** Answers every receipt check with a completed payment of `amount`. */
export const answerReceipts = (amount, receiptNo) => {
  oditClient.defaults.adapter = async (config) => ({
    data: {
      ok: true,
      receipt: { receiptNo, transactionStatus: "Completed", creditedPartyName: "Sample Organizer", settledAmount: `${amount} Birr` },
    },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  });
};

export const PASSWORD = "Test-only-pass-1";
export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
export const cookie = (id, role) => ({
  Cookie: `accessToken=${jwt.sign({ id: String(id), role }, process.env.ACCESS_TOKEN_SECRET)}`,
});

export const login = (email, slot = "buyer", password = PASSWORD) =>
  request(app).post("/api/app/login").send({ email, password, slot });
export const register = (email = "buyer@example.com", extra = {}) =>
  request(app).post("/api/app/register").send({ fullname: "Abel Tesfaye", email, password: PASSWORD, ...extra });
export const registerOrganizer = (email = "org@example.com", extra = {}) =>
  request(app)
    .post("/api/app/register-organizer")
    .send({ organizationName: "Sunrise Events", phone: "0911 234 567", firstName: "Sara", lastName: "Bekele", email, password: PASSWORD, ...extra });

export const closeRedis = () => redisClient.disconnect();
export { request };
