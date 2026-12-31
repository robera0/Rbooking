import { clockRange } from "./timeFormat.js";

// Pure rules behind the club screens. A "night" is the date it starts on, in
// Addis Ababa time, and runs until 8am the next morning.
const HOUR = 3600e3;
const DAY = 24 * HOUR;

export const tonight = (now = Date.now()) => new Date(now + 3 * HOUR - 8 * HOUR).toISOString().slice(0, 10);

const weekday = (night) => new Date(`${night}T12:00:00Z`).getUTCDay();

export const openNights = (openingHours = [], count = 14, now = Date.now()) => {
  const closed = new Set(openingHours.filter((h) => h.isOpen === false).map((h) => h.day));
  if (closed.size >= 7) return [];
  const start = Date.parse(`${tonight(now)}T12:00:00Z`);
  return Array.from({ length: 60 }, (_, i) => new Date(start + i * DAY).toISOString().slice(0, 10))
    .filter((night) => !closed.has(weekday(night)))
    .slice(0, count);
};

export const hoursOn = (openingHours = [], night) => {
  const found = openingHours.find((h) => h.day === weekday(night));
  return found?.closesAt ? clockRange(found.opensAt, found.closesAt) : "";
};

export const bySection = (tables = []) =>
  tables.reduce((groups, table) => {
    const section = table.section || "";
    const found = groups.find((g) => g.section === section);
    return found
      ? groups.map((g) => (g === found ? { ...g, tables: [...g.tables, table] } : g))
      : [...groups, { section, tables: [table] }];
  }, []);
