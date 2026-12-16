// Rules behind the Discover page: which section an event belongs in and what
// the quick filters match. Days are "YYYY-MM-DD" strings in Addis time.
import { isDateTbd } from "./postponed.js";
import { dateLocale, tx } from "../i18n/index.js";

const TIME_ZONE = "Africa/Addis_Ababa";
const CHEAP_LIMIT = 500;

const toDay = (date, timeZone) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

export const addisToday = (now = Date.now()) => toDay(new Date(now), TIME_ZONE);

export const eventDay = (event) => {
  const start = event?.dates?.start;
  const parsed = new Date(start?.dateTime ?? NaN);
  if (!Number.isNaN(parsed.getTime())) {
    return toDay(parsed, event.dates.timezone || TIME_ZONE);
  }
  return start?.localDate || "";
};

const addDays = (day, count) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

// The weekend is Friday to Sunday.
const weekendOf = (today) => {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const sunday = addDays(today, (7 - weekday) % 7);
  return { friday: addDays(sunday, -2), sunday };
};

const shortDay = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(dateLocale(), {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

// An event that already started but is still on counts as happening today.
const isThisWeekend = (event, today) => {
  const day = eventDay(event);
  if (!day || isDateTbd(event)) return false;
  const { friday, sunday } = weekendOf(today);
  const upcoming = day < today ? today : day;
  return upcoming >= friday && upcoming <= sunday;
};

const byDay = (a, b) =>
  (eventDay(a) || "9999").localeCompare(eventDay(b) || "9999");

// This weekend first, then one list of everything else by date, ending with
// whatever is sold out or finished (newest first).
export const groupEvents = (events, today, isSoldOut) => {
  const list = events || [];
  const gone = list.filter(isSoldOut).sort((a, b) => byDay(b, a));
  const open = list.filter((event) => !isSoldOut(event)).sort(byDay);
  const weekend = open.filter((event) => isThisWeekend(event, today));
  const rest = open.filter((event) => !isThisWeekend(event, today));
  const { friday, sunday } = weekendOf(today);
  return [
    {
      key: "weekend",
      title: tx("This weekend"),
      range: `${shortDay(friday)} – ${shortDay(sunday)}`,
      events: weekend,
    },
    {
      key: "more",
      title: weekend.length ? tx("More events") : tx("All events"),
      range: "",
      events: [...rest, ...gone],
    },
  ].filter((section) => section.events.length > 0);
};

const lowestPrice = (event) => {
  const range = event?.priceRanges?.[0];
  const price = range?.min ?? range?.price ?? event?.price;
  return price === undefined || price === null || price === "" ? null : Number(price);
};

export const QUICK_FILTERS = [
  { key: "all", label: tx("All") },
  { key: "today", label: tx("Today") },
  { key: "weekend", label: tx("This weekend") },
  { key: "cheap", label: tx("Under {amount} Birr", { amount: CHEAP_LIMIT }) },
];

export const matchesFilter = (filter, event, today) => {
  if (filter === "all") return true;
  if (filter === "cheap") {
    const price = lowestPrice(event);
    return price !== null && price < CHEAP_LIMIT;
  }
  const day = eventDay(event);
  if (!day || isDateTbd(event)) return false;
  if (filter === "today") return day === today;
  const { friday, sunday } = weekendOf(today);
  return day >= friday && day <= sunday;
};
