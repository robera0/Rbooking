// What the list and the event page say about an event.
import { dateLocale, tx } from "../../src/i18n/index.js";
import { isEventPassed8Hours } from "../../src/lib/eventEnded.js";
import { openTiers } from "../../src/lib/eventLabels.js";
import { venueText } from "../../src/lib/eventMap.js";
import { isDateTbd, isPostponed } from "../../src/lib/postponed.js";
import { sinkSoldOutEvents } from "../../src/lib/soldOut.js";
import { clockLabel, clockRange } from "../../src/lib/timeFormat.js";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const startMs = (event) => {
  const start = event?.dates?.start;
  const ms = Date.parse(start?.dateTime ?? (start?.localDate ? `${start.localDate}T${start.localTime || "00:00:00"}+03:00` : ""));
  // No date, or one still to be announced, goes to the end.
  return Number.isNaN(ms) || isDateTbd(event) ? Number.MAX_SAFE_INTEGER : ms;
};

export const isCancelled = (event) => event?.status === "cancelled" || event?.dates?.status?.code === "cancelled";

const ended = (event, now) => {
  if (isDateTbd(event)) return false;
  const end = Date.parse(event?.dates?.end?.dateTime ?? "");
  if (!Number.isNaN(end)) return now > end;
  const start = startMs(event);
  return start !== Number.MAX_SAFE_INTEGER ? now > start + 8 * 3_600_000 : isEventPassed8Hours(event);
};

/** Over by its own end, or by the clock. */
export const isOver = (event, now = Date.now()) => ended(event, now);

export const startOf = (event) => startMs(event);

export function closedReason(event, now = Date.now()) {
  if (isCancelled(event)) return tx("This event was cancelled");
  if (ended(event, now)) return tx("This event has already passed");
  return "";
}

export function groupEvents(events, now = Date.now()) {
  const open = (events ?? [])
    .filter((event) => !isCancelled(event) && !ended(event, now))
    .sort((a, b) => startMs(a) - startMs(b));
  const soon = (event) => startMs(event) < now + WEEK_MS;
  return [
    { title: tx("This week"), events: sinkSoldOutEvents(open.filter(soon)) },
    { title: tx("Coming up"), events: sinkSoldOutEvents(open.filter((event) => !soon(event))) },
  ].filter((group) => group.events.length);
}

export function searchEvents(events, query) {
  const wanted = String(query ?? "").trim().toLowerCase();
  if (!wanted) return events ?? [];
  const text = (event) =>
    [event.name, event.links?.venues?.name, event.links?.venues?.city, event.artist?.name].filter(Boolean).join(" ").toLowerCase();
  return (events ?? []).filter((event) => text(event).includes(wanted));
}

export const onSale = (tiers) => (tiers ?? []).filter((tier) => tier.isActive !== false);

const birr = (amount) => Number(amount).toLocaleString("en-US");

/** The cheapest ticket that can still be bought. */
export function priceLabel(tiers) {
  const prices = openTiers(tiers).map((tier) => Number(tier.price));
  if (!prices.length) return "";
  const low = Math.min(...prices);
  if (low === 0) return tx("Free");
  return tx(Math.max(...prices) > low ? "From {price} Birr" : "{price} Birr", { price: birr(low) });
}

const dateText = (value) =>
  new Intl.DateTimeFormat(dateLocale(), {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "Africa/Addis_Ababa",
  }).format(value);

/** "19:00" in Addis Ababa for a moment in time. */
export const addisClock = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(11, 16);

/** `named` also says which clock it is: for the pages about one event. */
export function whenLabel(event, { named = false } = {}) {
  if (isDateTbd(event)) return tx("Postponed · date TBA");
  const ms = startMs(event);
  if (ms === Number.MAX_SAFE_INTEGER) return tx("Date TBA");
  const clock = addisClock(ms);
  const date = `${dateText(new Date(ms))}, ${named ? clockRange(clock) : clockLabel(clock)}`;
  return isPostponed(event) ? tx("Postponed · {date}", { date }) : date;
}

/** Month and day for the tile of an event without a picture; null with no date. */
export function dayParts(event) {
  const ms = startMs(event);
  if (ms === Number.MAX_SAFE_INTEGER) return null;
  const part = (options) => new Intl.DateTimeFormat(dateLocale(), { ...options, timeZone: "Africa/Addis_Ababa" }).format(new Date(ms));
  return { month: part({ month: "short" }), day: part({ day: "numeric" }) };
}

export const placeLabel = venueText;
