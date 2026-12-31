// Days and hours are Ethiopian (UTC+3, no daylight saving).
import AppError from "../errors/AppError.js";
import { ADDIS_OFFSET_MS, DAY_MS, startOfToday } from "./dateRange.js";

export const TIMEZONE = "Africa/Addis_Ababa";
export const MAX_DAYS = 366;

export const dayOf = (date) => new Date(date.getTime() + ADDIS_OFFSET_MS).toISOString().slice(0, 10);
export const hourOf = (date) => new Date(date.getTime() + ADDIS_OFFSET_MS).getUTCHours();

// Midnight in Addis at the start of a YYYY-MM-DD day.
const startOfDay = (text) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text))) return null;
  const utc = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== text) return null;
  return new Date(utc.getTime() - ADDIS_OFFSET_MS);
};

const read = (value, fallback) => {
  if (value === undefined || value === "") return fallback;
  const date = startOfDay(value);
  if (!date) throw new AppError("Dates must look like 2026-12-31", 400);
  return date;
};

const span = (from, end) => ({ from, to: end, fromDay: dayOf(from), toDay: dayOf(new Date(end.getTime() - 1)) });

/** The days asked for (default the last 7) and the equal period before them. */
export function insightRange(query = {}, now = new Date()) {
  const last = read(query.to, startOfToday(now));
  const end = new Date(last.getTime() + DAY_MS);
  const wanted = read(query.from, new Date(end.getTime() - 7 * DAY_MS));
  if (wanted >= end) throw new AppError("The first day must not be after the last day", 400);
  const from = new Date(Math.max(wanted.getTime(), end.getTime() - MAX_DAYS * DAY_MS));
  const length = end - from;
  const previousFrom = new Date(from.getTime() - length);
  // While today is still running, stop the earlier period at the same time of day.
  const until = end > now ? new Date(Math.max(previousFrom.getTime() + 1, now.getTime() - length)) : from;
  const previous = span(previousFrom, until);
  return { ...span(from, end), previous };
}
