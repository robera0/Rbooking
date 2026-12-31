// Points the bot at this server when it starts, so nobody has to handle the bot
// token by hand. Only the server that has TELEGRAM_API_URL does this: a bot has
// one address, and a test copy must not take it from the live site.
import { callTelegram } from "./telegramApi.service.js";
import { telegramConfig } from "../utils/telegramConfig.js";
import { logEvent } from "../utils/logger.js";

const RETRY_MS = 30_000;
const ATTEMPTS = 5;
const HTTPS_ORIGIN = /^https:\/\/[^/\s]+$/;

const settingsFor = ({ apiUrl, siteUrl, webhookSecret }) => [
  [
    "setWebhook",
    {
      url: `${apiUrl}/api/telegram/webhook`,
      secret_token: webhookSecret,
      allowed_updates: ["message", "my_chat_member"],
    },
  ],
  [
    "setChatMenuButton",
    { menu_button: { type: "web_app", text: "Open Paysso", web_app: { url: `${siteUrl}/telegram.html` } } },
  ],
];

// The name of the setting that is missing or wrong, never its value.
const problemWith = ({ apiUrl, siteUrl, webhookSecret }) => {
  if (!HTTPS_ORIGIN.test(apiUrl)) return "TELEGRAM_API_URL";
  if (!HTTPS_ORIGIN.test(siteUrl)) return "CLIENT_URL";
  if (!webhookSecret) return "TELEGRAM_WEBHOOK_SECRET";
  return "";
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callUntilDone(method, body, { call, retryMs }) {
  for (let attempt = 1; ; attempt += 1) {
    const answer = await call(method, body);
    // Telegram refusing the request will not change by asking again.
    const final = answer.ok || (answer.code >= 400 && answer.code < 500 && answer.code !== 429);
    if (final || attempt >= ATTEMPTS) return answer;
    await pause(answer.retryAfter ? answer.retryAfter * 1000 : retryMs);
  }
}

/** Returns true when the bot now belongs to this server. Never throws. */
export async function connectBot({ call = callTelegram, retryMs = RETRY_MS, config = telegramConfig() } = {}) {
  if (!config.enabled || !config.apiUrl) return false;
  const setting = problemWith(config);
  if (setting) {
    logEvent("error", "telegram.connect_failed", { reason: "bad_setting", setting });
    return false;
  }
  for (const [method, body] of settingsFor(config)) {
    const answer = await callUntilDone(method, body, { call, retryMs });
    if (!answer.ok) {
      logEvent("error", "telegram.connect_failed", { method, code: answer.code });
      return false;
    }
  }
  logEvent("info", "telegram.connected", { site: config.siteUrl });
  return true;
}
