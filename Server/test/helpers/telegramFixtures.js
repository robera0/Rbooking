// Made-up Telegram settings and self-signed launch data for tests.
import crypto from "node:crypto";
import mongoose from "mongoose";

export const BOT_TOKEN = "123456:TEST-made-up-token";

export const useTelegramEnv = () =>
  Object.assign(process.env, {
    ACCESS_TOKEN_SECRET: "access-secret-for-tests",
    REFRESH_TOKEN_SECRET: "refresh-secret-for-tests",
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    TELEGRAM_TOKEN_SECRET: "telegram-secret-for-tests",
    TELEGRAM_WEBHOOK_SECRET: "webhook-secret-for-tests",
    TELEGRAM_BOT_USERNAME: "PayssoTestBot",
    TELEGRAM_APP_NAME: "app",
    CLIENT_URL: "https://paysso.test",
    API_KEY: process.env.API_KEY || "test-key",
  });

export function signInitData(fields, botToken = BOT_TOKEN) {
  const check = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

export const initDataFor = (id, { user = {}, startParam, authDate, botToken } = {}) =>
  signInitData(
    {
      auth_date: String(authDate ?? Math.floor(Date.now() / 1000)),
      query_id: "AAF-test",
      user: JSON.stringify({ id, first_name: "Abel", last_name: "T", language_code: "en", ...user }),
      ...(startParam && { start_param: startParam }),
    },
    botToken,
  );

const HOUR = 3_600_000;

/** An organizer, a published event and one ticket type. */
export async function seedEvent({ price = 0, startsIn = 72 * HOUR, registrationForm, userId } = {}) {
  const { AdminProfile } = await import("../../models/adminProfile.model.js");
  const { GenericEvent } = await import("../../models/events.model.js");
  const { TicketModel } = await import("../../models/ticket.model.js");
  const organizerUserId = userId ?? new mongoose.Types.ObjectId();
  const profile = await AdminProfile.create({
    userId: organizerUserId,
    firstName: "Org",
    lastName: "Owner",
    phone: "0911000000",
    email: "org@example.com",
    organizationName: "Org Events",
    paymentMethods: [{ provider: "Telebirr", accountNumber: "0900000000", receiverName: "Sample Organizer" }],
  });
  const start = new Date(Date.now() + startsIn);
  const event = await GenericEvent.create({
    adminId: profile._id,
    name: "Jazz <Night>",
    status: "published",
    dates: { start: { dateTime: start }, end: { dateTime: new Date(start.getTime() + 4 * HOUR) } },
    links: { venues: { name: "Hall" } },
    ...(registrationForm && { registrationForm }),
  });
  const tier = await TicketModel.create({
    eventId: event._id,
    name: "Regular",
    price,
    totalQuantity: 10,
    availableQuantity: 10,
  });
  return { profile, event, tier, organizerUserId };
}
