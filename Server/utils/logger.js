// The application log: one JSON object per line in logs/app-YYYY-MM-DD.log,
// with warnings and errors repeated in logs/error-YYYY-MM-DD.log. Everything
// is cleaned before it is written, and logging never breaks a request.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AsyncLocalStorage } from "node:async_hooks";
import { maskEmail, plainEmail } from "./mailLog.js";

const DEFAULT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "logs");
let keepDays = 30;
// Set from the platform settings once they have been read.
export const setLogKeepDays = (days) => {
  keepDays = days;
};
// A runaway loop must not fill the hosting disk.
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_TEXT = 600;
// Longer text is cut before it is cleaned: cleaning gets far slower with length.
const MAX_CLEANED = 1000;
const MAX_ITEMS = 20;
const MAX_FIELDS = 60;
const MAX_DEPTH = 5;

/** Carries the request id to anything logged while a request is handled. */
export const logContext = new AsyncLocalStorage();

const SECRET_KEY = /init[-_]?data|pass(word)?|token|secret|api[-_]?key|authorization|cookie|^code$|otp|credential/i;
const HIDDEN_KEY = /^(attendees|answers)$/i;
const last4 = (value) => `***${String(value).replace(/\s/g, "").slice(-4)}`;

// Cut between words, so half an email or token is never left unrecognised.
const shorten = (text) => {
  if (text.length <= MAX_CLEANED) return text;
  const start = text.slice(0, MAX_CLEANED);
  const words = start.slice(0, start.search(/\s\S*$/) + 1);
  return words.trim() ? `${words}…` : `[${text.length} characters]`;
};

const cleanText = (text) => {
  if (text.startsWith("data:")) return "[data url]";
  const safe = shorten(text)
    // Telegram launch data signs a person in; the bot token is in its API addresses.
    .replace(/[^\s"']*\bhash=[0-9a-f]{64}[^\s"']*/g, "[launch data]")
    .replace(/bot\d+:[\w-]+/g, "bot[token]")
    .replace(/(app|ush)_[\w-]{43}/g, "[token]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token]")
    .replace(/(\w+(?:\+\w+)?:\/\/)[^/\s:@]+:[^/\s@]+@/g, "$1***@")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, (email) => maskEmail(email));
  return safe.length > MAX_TEXT ? `${safe.slice(0, MAX_TEXT)}…` : safe;
};

export function redact(value, key = "", depth = 0) {
  if (value === undefined || value === null || value === "") return value;
  if (SECRET_KEY.test(key)) return "[hidden]";
  if (HIDDEN_KEY.test(key)) return `[${[].concat(value).length} hidden]`;
  if (/email/i.test(key) && typeof value === "string") return plainEmail(value);
  if (/phone|account/i.test(key) && typeof value !== "object") return last4(value);
  if (typeof value === "string") return cleanText(value);
  if (typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    // Only these: an HTTP error also carries its request headers and keys.
    return {
      name: value.name,
      message: cleanText(String(value.message)),
      ...(value.code && { code: value.code }),
      ...(value.statusCode && { statusCode: value.statusCode }),
      ...(value.response && {
        response: { status: value.response.status, data: redact(value.response.data, "data", depth + 1) },
      }),
      stack: String(value.stack).split("\n").slice(0, 12).map(cleanText),
    };
  }
  // Mongo ids and the like describe themselves as text.
  if (typeof value.toHexString === "function") return value.toHexString();
  if (Buffer.isBuffer(value)) return `[${value.length} bytes]`;
  if (depth >= MAX_DEPTH) return "[…]";
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ITEMS).map((item) => redact(item, key, depth + 1));
  }
  const fields = Object.entries(value);
  return Object.fromEntries([
    ...fields.slice(0, MAX_FIELDS).map(([k, v]) => [k, redact(v, k, depth + 1)]),
    ...(fields.length > MAX_FIELDS ? [["…", `${fields.length - MAX_FIELDS} more`]] : []),
  ]);
}

// Where the files are read from, even when nothing is being written.
export const logDirectory = () => process.env.LOG_DIR || DEFAULT_DIR;

const logDir = () => {
  if (process.env.LOG_DIR) return process.env.LOG_DIR;
  // Tests write nothing unless they ask for a folder.
  return process.env.NODE_ENV === "test" ? null : DEFAULT_DIR;
};

export function pruneLogs(now = new Date()) {
  const dir = logDir();
  if (!dir || !fs.existsSync(dir)) return;
  const oldest = new Date(now.getTime() - keepDays * 86_400_000).toISOString().slice(0, 10);
  for (const file of fs.readdirSync(dir)) {
    const day = file.match(/^(?:app|error)-(\d{4}-\d{2}-\d{2})\.log$/)?.[1];
    if (day && day < oldest) fs.rmSync(path.join(dir, file), { force: true });
  }
}

let prunedOn = "";

export function logEvent(level, event, data = {}) {
  try {
    const dir = logDir();
    if (!dir) return;
    const time = new Date().toISOString();
    const day = time.slice(0, 10);
    const requestId = logContext.getStore()?.requestId;
    const line = `${JSON.stringify({ time, level, event, ...(requestId && { requestId }), ...redact(data) })}\n`;
    fs.mkdirSync(dir, { recursive: true });
    if (prunedOn !== day) {
      prunedOn = day;
      pruneLogs();
    }
    for (const name of level === "info" ? ["app"] : ["app", "error"]) {
      const file = path.join(dir, `${name}-${day}.log`);
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) continue;
      fs.appendFileSync(file, line);
    }
  } catch (error) {
    process.stderr.write(`Could not write the log: ${error.message}\n`);
  }
}
