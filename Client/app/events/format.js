// Dates as the app writes them, in Addis Ababa time.
import { dateLocale, tx } from "../../src/i18n/index.js";
import { isDateTbd } from "../../src/lib/postponed.js";
import { clockLabel } from "../../src/lib/timeFormat.js";
import { addisClock, placeLabel, startOf } from "../../telegram/lib/events.js";
import { dayMs, dayNumber } from "./days.js";

const part = (ms, options) =>
  new Intl.DateTimeFormat(dateLocale() === "am-ET" ? "am-ET" : "en-GB", { ...options, timeZone: "Africa/Addis_Ababa" }).format(ms);

export const weekday = (ms) => part(ms, { weekday: "short" });
export const dayOfMonth = (ms) => part(ms, { day: "numeric" });
export const monthShort = (ms) => part(ms, { month: "short" });
export const longDate = (ms) => part(ms, { weekday: "short", day: "numeric", month: "long" }).replace(",", "");

/** { ms, date, time } of the start; ms is null while there is no date. */
export function startParts(event) {
  const ms = startOf(event);
  if (ms === Number.MAX_SAFE_INTEGER) {
    return { ms: null, date: isDateTbd(event) ? tx("Postponed · date TBA") : tx("Date TBA"), time: "" };
  }
  return { ms, date: longDate(ms), time: clockLabel(addisClock(ms)) };
}

export function dayTitle(day, now = Date.now()) {
  const away = day - dayNumber(now);
  if (away === 0) return tx("Today");
  return away === 1 ? tx("Tomorrow") : longDate(dayMs(day));
}

/** "Tomorrow, 16:00" or "Sat 9 January, 14:00". */
export function whenLine(event, now = Date.now()) {
  const { ms, date, time } = startParts(event);
  if (ms === null) return date;
  const day = dayNumber(ms);
  return `${day >= dayNumber(now) ? dayTitle(day, now) : date}, ${time}`;
}

/** Just the venue's name; the city is left to the map. */
export const venueName = (event) => event.links?.venues?.name?.trim() || placeLabel(event);
