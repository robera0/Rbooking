// The only file that talks to Telegram. Never throws, and never logs the
// request address: it holds the bot token.
import { telegramConfig } from "../utils/telegramConfig.js";

const TIMEOUT_MS = 10_000;

export async function callTelegram(method, body) {
  const { enabled, apiBase, botToken } = telegramConfig();
  if (!enabled) return { ok: false, code: 0, blocked: false };
  try {
    const response = await fetch(`${apiBase}/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await response.json();
    if (data?.ok) return { ok: true, result: data.result };
    const code = data?.error_code ?? response.status;
    return {
      ok: false,
      code,
      ...(data?.parameters?.retry_after && { retryAfter: Number(data.parameters.retry_after) }),
      // Blocked the bot, never started it, or no such chat.
      blocked: code === 403 || (code === 400 && /chat not found/i.test(data?.description ?? "")),
    };
  } catch {
    return { ok: false, code: 0, blocked: false };
  }
}
