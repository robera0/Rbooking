// The Events screen's week: which day each open event falls on, in Addis Ababa
// time, and what comes after the chosen day.
import { groupEvents, startOf } from "../../telegram/lib/events.js";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const UNDATED = Number.MAX_SAFE_INTEGER;
export const WEEK = 7;

/** Days since 1970 in Addis Ababa (UTC+3 all year). */
export const dayNumber = (ms) => Math.floor((ms + 3 * HOUR) / DAY);
/** Noon there on that day: safe to format as a date. */
export const dayMs = (day) => day * DAY + 9 * HOUR;

/** Open events with their day, soonest first. One that has begun counts as today. */
export function datedEvents(events, now = Date.now()) {
  const today = dayNumber(now);
  return groupEvents(events, now)
    .flatMap((group) => group.events)
    .map((event) => {
      const start = startOf(event);
      return { event, start, day: start === UNDATED ? null : Math.max(today, dayNumber(start)) };
    })
    .sort((a, b) => a.start - b.start);
}

/** Seven days from today, or from the first event when this week has none. */
export function weekStrip(dated, now = Date.now()) {
  const today = dayNumber(now);
  const busy = new Set(dated.map((item) => item.day).filter((day) => day !== null));
  const first = busy.size ? Math.min(...busy) : today;
  const from = first < today + WEEK ? today : first;
  const days = Array.from({ length: WEEK }, (_, index) => ({ day: from + index, hasEvents: busy.has(from + index) }));
  return { days, first: busy.size ? first : null };
}

export function chosenDay(strip, wanted) {
  return strip.days.some((item) => item.day === wanted && item.hasEvents) ? wanted : strip.first;
}

/** The chosen day's events, then everything later (dates still to come last). */
export function splitByDay(dated, day) {
  return {
    on: dated.filter((item) => item.day === day).map((item) => item.event),
    later: dated.filter((item) => item.day === null || item.day > (day ?? -1)).map((item) => item.event),
  };
}
