// The admin setting that says where Telegram buyers pay. It is stored with the
// other platform settings, so a change needs no restart.
import { PlatformSetting } from "../models/platformSetting.model.js";

export const TELEGRAM_PAYMENT_MODES = ["in_app", "website", "off"];

export async function getTelegramPayment() {
  const doc = await PlatformSetting.findOne({ key: "platform" }).select("telegramPayment").lean();
  return TELEGRAM_PAYMENT_MODES.includes(doc?.telegramPayment) ? doc.telegramPayment : "in_app";
}
