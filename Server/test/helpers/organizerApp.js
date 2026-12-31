// The routes the organizer features touch, mounted as app.js mounts them, with
// a stand-in for the picture host so nothing leaves the computer.
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { useTelegramEnv, initDataFor } from "./telegramFixtures.js";

useTelegramEnv();
const { default: telegramRouter } = await import("../../routes/telegram.routes.js");
const { default: eventRouter } = await import("../../routes/event.routes.js");
const { default: adminRouter } = await import("../../routes/admin.routes.js");
const { default: adminSettingsRouter } = await import("../../routes/adminSettings.routes.js");
const { default: errorHandler } = await import("../../errors/errorHandler.js");
const { imageUploader } = await import("../../liberary/index.js");
await import("../../models/comment.model.js");

let uploaded = 0;
imageUploader.uploadMultipleImage = async (paths) => paths.map(() => `https://pictures.test/${++uploaded}.jpg`);

export const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/telegram", telegramRouter);
app.use("/api", eventRouter);
app.use("/api/auth/admin", adminRouter);
app.use("/api/auth/admin", adminSettingsRouter);
app.use(errorHandler);

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
export const webCookie = (id, role = "admin") => ({
  Cookie: `accessToken=${jwt.sign({ id: String(id), role }, process.env.ACCESS_TOKEN_SECRET)}`,
});

export const signIn = async (id) =>
  (await request(app).post("/api/telegram/session").send({ initData: initDataFor(id), as: "buyer" })).body;

export const makeOrganizer = (token, body = { organizationName: "Sunrise Events", phone: "0911 234 567" }) =>
  request(app).post("/api/telegram/organizer").set(bearer(token)).send(body);

/** A signed-in person who has just made their organizer account. */
export async function newOrganizer(id) {
  const buyer = await signIn(id);
  const made = (await makeOrganizer(buyer.token)).body;
  return { buyer: made.token, organizer: made.organizerToken, me: made.me };
}

export const TELEBIRR = { provider: "Telebirr", accountNumber: "0911234567", receiverName: "Abel" };
export const savePayment = (token, paymentMethods = [TELEBIRR]) =>
  request(app).put("/api/telegram/organizer/payment").set(bearer(token)).send({ paymentMethods });

const HOUR = 3_600_000;
export const dates = (inHours = 72) => {
  const start = Date.now() + inHours * HOUR;
  return { start: { dateTime: new Date(start) }, end: { dateTime: new Date(start + 3 * HOUR) } };
};

export const tier = (price, extra = {}) => ({ type: "Regular", min: price, capacity: 50, isActive: true, ...extra });

export const draftBody = (extra = {}) => ({
  type: "generic",
  name: "Night Market",
  links: JSON.stringify({ venues: { name: "Hall" } }),
  dates: JSON.stringify(dates()),
  status: "draft",
  ...extra,
});

export const addDraft = (auth, extra) => request(app).post("/api/auth/admin/addEvents").set(auth).send(draftBody(extra));

export const patchEvent = (auth, eventId, { priceRanges, dates: sent, ...body }) =>
  request(app)
    .patch(`/api/auth/admin/events/${eventId}`)
    .set(auth)
    .send({
      ...body,
      ...(priceRanges !== undefined && { priceRanges: JSON.stringify(priceRanges) }),
      ...(sent && { dates: JSON.stringify(sent) }),
    });

export const oid = () => new mongoose.Types.ObjectId();
export { request };
