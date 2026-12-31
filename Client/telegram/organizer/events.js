// The organizer's list: what is on today or ahead, and what is over.
import { isDateTbd } from "../../src/lib/postponed.js";

const HOUR = 3_600_000;
// An event with no end time counts as over 8 hours after it starts.
const DEFAULT_LENGTH_MS = 8 * HOUR;
// Addis Ababa is UTC+3 all year.
const addisDay = (ms) => Math.floor((ms + 3 * HOUR) / (24 * HOUR));

const startMs = (event) => {
  const start = event.dates?.start;
  const local = start?.localDate ? `${start.localDate}T${start.localTime || "00:00:00"}+03:00` : "";
  return Date.parse(start?.dateTime ?? local);
};

const isPast = (event, now) => {
  const start = startMs(event);
  if (isDateTbd(event) || Number.isNaN(start)) return false;
  const end = Date.parse(event.dates.end?.dateTime ?? "");
  const over = now > (Number.isNaN(end) ? start + DEFAULT_LENGTH_MS : end);
  return over && addisDay(start) !== addisDay(now);
};

const sortKey = (event) => {
  const start = startMs(event);
  return Number.isNaN(start) || isDateTbd(event) ? Number.MAX_SAFE_INTEGER : start;
};

export function splitEvents(events, now = Date.now()) {
  const sorted = [...(events ?? [])].sort((a, b) => sortKey(a) - sortKey(b));
  return {
    current: sorted.filter((event) => !isPast(event, now)),
    past: sorted.filter((event) => isPast(event, now)).reverse(),
  };
}
