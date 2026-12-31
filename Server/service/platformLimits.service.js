import { PlatformSetting, getPlatformSetting } from "../models/platformSetting.model.js";
import { DEFAULT_LIMITS, resolveLimits, validateLimits } from "../utils/platformLimits.js";
import { setLogKeepDays } from "../utils/logger.js";
import { recordAudit } from "./audit.service.js";
import { TELEGRAM_PAYMENT_MODES } from "./telegramPayment.service.js";
import AppError from "../errors/AppError.js";

// Read on many requests, so kept briefly. Each server process has its own copy:
// a change reaches the others within this time.
const FRESH_MS = 30_000;
let cache = null;

export const forgetLimits = () => {
  cache = null;
};

/** The limits in force. Never throws: the defaults apply if they cannot be read. */
export async function getLimits() {
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.limits;
  try {
    const doc = await PlatformSetting.findOne({ key: "platform" }).select("limits").lean();
    cache = { at: Date.now(), limits: resolveLimits(doc?.limits) };
    setLogKeepDays(cache.limits.logKeepDays);
    return cache.limits;
  } catch (error) {
    console.error("Could not read platform limits:", error.message);
    return cache?.limits ?? DEFAULT_LIMITS;
  }
}

const snapshot = async () => {
  const setting = await getPlatformSetting();
  return {
    commissionRate: setting?.commissionRate ?? 0.1,
    telegramPayment: setting?.telegramPayment || "in_app",
    limits: await getLimits(),
  };
};

export async function saveSettings(req, body) {
  const $set = { updatedBy: req.user?.id || null };

  if (body?.commissionRate !== undefined) {
    const rate = body.commissionRate;
    if (typeof rate !== "number" || !(rate >= 0 && rate <= 1)) {
      throw new AppError("Commission must be between 0% and 100%", 400);
    }
    $set.commissionRate = rate;
  }
  if (body?.telegramPayment !== undefined) {
    if (!TELEGRAM_PAYMENT_MODES.includes(body.telegramPayment)) {
      throw new AppError("Choose how Telegram buyers pay", 400);
    }
    $set.telegramPayment = body.telegramPayment;
  }
  if (body?.limits !== undefined) {
    const { values, error } = validateLimits(body.limits);
    if (error) throw new AppError(error, 400);
    for (const [key, value] of Object.entries(values)) $set[`limits.${key}`] = value;
  }
  if (Object.keys($set).length === 1) throw new AppError("Nothing to change", 400);

  forgetLimits();
  const before = await snapshot();
  await PlatformSetting.findOneAndUpdate(
    { key: "platform" },
    { $set, $setOnInsert: { key: "platform" } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  forgetLimits();
  const after = await snapshot();

  await recordAudit({
    req,
    action: "settings.update",
    entityType: "settings",
    entityId: "platform",
    message: "Platform settings updated",
    before,
    after,
  });
  return after;
}
