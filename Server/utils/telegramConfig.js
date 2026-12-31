// The Telegram settings from the environment. Read on each call, so a server
// without a bot token starts normally with the feature off.
const REAL_API = "https://api.telegram.org";

export function telegramConfig(env = process.env) {
  const botToken = env.TELEGRAM_BOT_TOKEN || "";
  const tokenSecret = env.TELEGRAM_TOKEN_SECRET || "";
  // Sharing the website's secret would let a Telegram token be exchanged for
  // a full website session, so that setup is treated as not set up.
  const ownSecret =
    Boolean(tokenSecret) && tokenSecret !== env.ACCESS_TOKEN_SECRET && tokenSecret !== env.REFRESH_TOKEN_SECRET;
  return {
    enabled: Boolean(botToken) && ownSecret,
    botToken,
    tokenSecret,
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || "",
    botUsername: env.TELEGRAM_BOT_USERNAME || "",
    appName: env.TELEGRAM_APP_NAME || "",
    siteUrl: (env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, ""),
    // This server's own public address. Set it on the live server only.
    apiUrl: (env.TELEGRAM_API_URL || "").trim().replace(/\/+$/, ""),
    // Only local work may point somewhere else: the bot token goes with every call.
    apiBase: (env.NODE_ENV !== "production" && env.TELEGRAM_API_BASE) || REAL_API,
  };
}

/** A link that opens the mini app, on an event when `startParam` says so. */
export function miniAppLink(startParam = "", config = telegramConfig()) {
  const query = startParam ? `?startapp=${encodeURIComponent(startParam)}` : "";
  if (config.botUsername && config.appName) return `https://t.me/${config.botUsername}/${config.appName}${query}`;
  if (config.botUsername) return `https://t.me/${config.botUsername}${query || "?startapp"}`;
  return `${config.siteUrl}/telegram.html`;
}

/** The start of every event's mini app link; the event's id goes after it. */
export const eventLinkStart = (config = telegramConfig()) => (config.botUsername ? miniAppLink("e_", config) : "");

/**
 * A button for the bot's private messages. It opens the mini app itself, so it
 * works before BotFather knows the app; a t.me link would do nothing until then.
 * Telegram takes such buttons in private chats only, and only for https.
 */
export function openAppButton(text, startParam = "", config = telegramConfig()) {
  if (!config.siteUrl.startsWith("https://")) return { text, url: miniAppLink(startParam, config) };
  const query = startParam ? `?open=${encodeURIComponent(startParam)}` : "";
  return { text, web_app: { url: `${config.siteUrl}/telegram.html${query}` } };
}
