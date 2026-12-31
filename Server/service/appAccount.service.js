// What the phone app knows about the signed-in person, and changes to it.
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import AppError from "../errors/AppError.js";
import { normalizeEthiopianPhone } from "../utils/phone.js";
import { telegramConfig } from "../utils/telegramConfig.js";
import { changeOrganizerDetails } from "./organizerDetails.service.js";

const LANGUAGES = ["en", "am"];

async function namedBy(userId, slot) {
  if (slot === "organizer") {
    const profile = await AdminProfile.findOne({ userId }).select("firstName lastName phone").lean();
    const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(" ");
    return { name, phone: profile?.phone ?? "" };
  }
  const profile = await ProfileModel.findOne({ userId }).select("fullName phone").lean();
  return { name: profile?.fullName ?? "", phone: profile?.phone ?? "" };
}

export async function describeMe(userId, slot) {
  const user = await UserModel.findById(userId).select("email language").lean();
  return {
    ...(await namedBy(userId, slot)),
    email: user.email,
    language: user.language ?? "en",
    // The app sends no messages yet; the shared screens read this.
    notifySales: false,
    slot,
  };
}

/** Sent with `me`: how this app pays, and where the website is. */
export const appSettings = () => ({ paymentMode: "in_app", siteUrl: telegramConfig().siteUrl });

function readPhone(value, slot) {
  if (value === "" && slot === "buyer") return "";
  const phone = typeof value === "string" && value.length <= 30 ? normalizeEthiopianPhone(value) : "";
  if (!phone) throw new AppError("Enter an Ethiopian mobile number, like 0911 234 567", 400);
  return phone;
}

function readChanges(body, slot) {
  const readers = {
    language: (value) => {
      if (!LANGUAGES.includes(value)) throw new AppError("Nothing to change", 400);
      return value;
    },
    phone: (value) => readPhone(value, slot),
  };
  const entries = Object.entries(body ?? {});
  if (!entries.length || !entries.every(([key]) => Object.hasOwn(readers, key))) {
    throw new AppError("Nothing to change", 400);
  }
  return Object.fromEntries(entries.map(([key, value]) => [key, readers[key](value)]));
}

async function savePhone(req, phone) {
  const { id, app } = req.user;
  if (app.slot === "organizer") {
    return changeOrganizerDetails(req, id, { phone }, "Organizer phone changed in the app");
  }
  const user = await UserModel.findById(id).select("email").lean();
  return ProfileModel.updateOne(
    { userId: id },
    { $set: { phone }, $setOnInsert: { fullName: user.email.split("@")[0] } },
    { upsert: true },
  );
}

export async function updateMe(req) {
  const { language, phone } = readChanges(req.body, req.user.app.slot);
  if (language !== undefined) await UserModel.updateOne({ _id: req.user.id }, { $set: { language } });
  if (phone !== undefined) await savePhone(req, phone);
  return describeMe(req.user.id, req.user.app.slot);
}
