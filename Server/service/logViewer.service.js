// Reads the log files for the super admin console. Only the names built here
// can be opened, and entries are cleaned again before they are sent.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import AppError from "../errors/AppError.js";
import { logDirectory, redact } from "../utils/logger.js";

const PAGE_SIZE = 50;
const MAX_PAGE = 100;

// source -> the file it reads; the first two have one file per day.
const SOURCES = {
  problems: { daily: "error" },
  all: { daily: "app" },
  verification: { file: "ticket-verification-failures.log" },
  mail: { file: "mail.log" },
};

const daysIn = (dir) => {
  if (!fs.existsSync(dir)) return [];
  const days = fs.readdirSync(dir)
    .map((file) => file.match(/^app-(\d{4}-\d{2}-\d{2})\.log$/)?.[1])
    .filter(Boolean);
  return days.sort().reverse();
};

// Mail lines read "time EVENT {details}".
const MAIL_LINE = /^(\S+ [^{]*)(\{.*\})$/;

const parseText = (line) => {
  const [, start, details] = line.match(MAIL_LINE) ?? [];
  if (!details) return { text: redact(line) };
  try {
    return { text: `${redact(start)}${JSON.stringify(redact(JSON.parse(details)))}` };
  } catch {
    return { text: redact(line) };
  }
};

const parse = (line) => {
  try {
    const entry = JSON.parse(line);
    return entry && typeof entry === "object" ? redact(entry) : { text: redact(line) };
  } catch {
    return parseText(line);
  }
};

// Reads line by line, holding on to only as many matches as the page needs.
async function newestMatches(file, needle, keep) {
  let total = 0;
  let kept = [];
  if (!fs.existsSync(file)) return { total, kept };
  const lines = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line || (needle && !line.toLowerCase().includes(needle))) continue;
    total += 1;
    kept.push(line);
    if (kept.length > keep * 2) kept = kept.slice(-keep);
  }
  return { total, kept: kept.slice(-keep).reverse() };
}

export async function readLogs({ source = "problems", date, q = "", page = 1 } = {}) {
  if (!Object.hasOwn(SOURCES, source)) throw new AppError("Unknown log source", 400);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError("Invalid date", 400);
  if (typeof q !== "string" || q.length > 200) throw new AppError("Invalid search", 400);

  const dir = logDirectory();
  const dates = daysIn(dir);
  const { daily, file } = SOURCES[source];
  const day = daily ? date || dates[0] : undefined;
  const name = file ?? (day ? `${daily}-${day}.log` : null);
  const current = Math.min(Math.max(Math.floor(Number(page)) || 1, 1), MAX_PAGE);

  const { total, kept } = name
    ? await newestMatches(path.join(dir, name), q.trim().toLowerCase(), current * PAGE_SIZE)
    : { total: 0, kept: [] };

  return {
    source,
    date: day,
    dates,
    total,
    page: current,
    pages: Math.min(Math.max(Math.ceil(total / PAGE_SIZE), 1), MAX_PAGE),
    limit: PAGE_SIZE,
    entries: kept.slice((current - 1) * PAGE_SIZE).map(parse),
  };
}
