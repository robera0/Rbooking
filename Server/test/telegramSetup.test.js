import { test } from "node:test";
import assert from "node:assert/strict";
import { connectBot } from "../service/telegramSetup.service.js";
import { telegramConfig } from "../utils/telegramConfig.js";

const env = {
  TELEGRAM_BOT_TOKEN: "1:x",
  TELEGRAM_TOKEN_SECRET: "own",
  TELEGRAM_WEBHOOK_SECRET: "hook",
  TELEGRAM_API_URL: "https://api.example.com/",
  CLIENT_URL: "https://example.com",
};
const run = async (changes = {}, answers = []) => {
  const calls = [];
  const call = async (method, body) => (calls.push({ method, body }), answers[calls.length - 1] ?? { ok: true });
  const done = await connectBot({ call, retryMs: 1, config: telegramConfig({ ...env, ...changes }) });
  return { done, calls, methods: calls.map((c) => c.method) };
};

test("the live server points the bot at itself", async () => {
  const { done, calls } = await run();
  assert.equal(done, true);
  assert.equal(calls[0].body.url, "https://api.example.com/api/telegram/webhook");
  assert.equal(calls[0].body.secret_token, "hook");
  assert.equal(calls[1].body.menu_button.web_app.url, "https://example.com/telegram.html");
});

test("a server without TELEGRAM_API_URL or a token leaves the bot alone", async () => {
  assert.deepEqual((await run({ TELEGRAM_API_URL: "" })).methods, []);
  assert.deepEqual((await run({ TELEGRAM_BOT_TOKEN: "" })).methods, []);
});

test("a wrong setting is refused before Telegram is asked", async () => {
  for (const bad of [{ TELEGRAM_API_URL: "http://api.example.com" }, { TELEGRAM_API_URL: "https://api.example.com/api" }, { CLIENT_URL: "" }, { TELEGRAM_WEBHOOK_SECRET: "" }]) {
    const { done, methods } = await run(bad);
    assert.equal(done, false);
    assert.deepEqual(methods, []);
  }
});

test("a lost connection is tried again, a refusal is not", async () => {
  const lost = await run({}, [{ ok: false, code: 0 }, { ok: false, code: 429 }]);
  assert.equal(lost.done, true);
  assert.deepEqual(lost.methods, ["setWebhook", "setWebhook", "setWebhook", "setChatMenuButton"]);
  const refused = await run({}, [{ ok: false, code: 401 }]);
  assert.equal(refused.done, false);
  assert.deepEqual(refused.methods, ["setWebhook"]);
});
