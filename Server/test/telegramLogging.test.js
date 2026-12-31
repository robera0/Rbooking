import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { initDataFor, BOT_TOKEN } from "./helpers/telegramFixtures.js";

const dir = mkdtempSync(path.join(os.tmpdir(), "tg-log-"));
process.env.LOG_DIR = dir;
const { logEvent } = await import("../utils/logger.js");
const { requestLog, resumeLogContext } = await import("../middlewares/requestLog.js");

const written = () => readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("");

test("launch data and the bot token never reach a log line; webhook bodies are not logged", async () => {
  const app = express();
  app.use(requestLog, express.json(), resumeLogContext);
  app.post("/api/telegram/session", (_req, res) => res.status(401).json({ message: "no" }));
  app.post("/api/telegram/webhook", (_req, res) => res.json({}));
  const initData = initDataFor(42);
  const hash = new URLSearchParams(initData).get("hash");
  await request(app).post("/api/telegram/session").send({ initData });
  await request(app).post("/api/telegram/webhook").send({ message: { contact: { phone_number: "251911223344" }, text: "private words" } });
  logEvent("info", "test", { init_data: initData, note: `failed for ${initData}`, url: `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage` });
  await new Promise((resolve) => setTimeout(resolve, 50));
  const text = written();
  assert.ok(text.includes("/api/telegram/session"));
  assert.ok(!text.includes(hash));
  assert.ok(!text.includes("made-up-token"));
  assert.ok(!text.includes("private words"));
  rmSync(dir, { recursive: true, force: true });
});
