// Checks the launch data Telegram signs when it opens a mini app.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
import crypto from "node:crypto";

const HOUR = 3_600_000;
// Telegram's clock and ours may differ a little.
const SKEW_MS = 60_000;
const HEX_HASH = /^[0-9a-f]{64}$/;

const refuse = (reason) => ({ ok: false, reason });

const signatureMatches = (params, hash, botToken) => {
  const check = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secret).update(check).digest();
  return HEX_HASH.test(hash) && crypto.timingSafeEqual(expected, Buffer.from(hash, "hex"));
};

const readUser = (text) => {
  try {
    const user = JSON.parse(text);
    if (!Number.isSafeInteger(user?.id) || user.id <= 0) return null;
    return {
      id: String(user.id),
      firstName: String(user.first_name ?? "").slice(0, 64),
      lastName: String(user.last_name ?? "").slice(0, 64),
      language: String(user.language_code ?? "").toLowerCase().startsWith("am") ? "am" : "en",
      canMessage: user.allows_write_to_pm === true,
    };
  } catch {
    return null;
  }
};

export function checkInitData(initData, botToken, now = Date.now(), maxAgeMs = HOUR) {
  if (typeof initData !== "string" || !initData || !botToken) return refuse("missing");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return refuse("missing");
  if (!signatureMatches(params, hash, botToken)) return refuse("bad_signature");

  const signedAt = Number(params.get("auth_date")) * 1000;
  const age = now - signedAt;
  if (!signedAt || age > maxAgeMs || age < -SKEW_MS) return refuse("expired");

  const user = readUser(params.get("user"));
  if (!user) return refuse("missing");
  const startParam = params.get("start_param");
  return { ok: true, user, ...(startParam && { startParam }) };
}
