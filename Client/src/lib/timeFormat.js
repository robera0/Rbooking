// How times are shown: "24" (19:00) or "et", the Ethiopian clock, which counts
// from 6 in the morning and 6 in the evening (1:00 evening). Only the display:
// what is saved and sent to the server is always "HH:mm" in 24 hours.
import { tx } from "../i18n/index.js";

const STORAGE_KEY = "paysso-time";
const listeners = new Set();
// Kept here too, for browsers that refuse storage.
let chosen = null;

const clean = (value) => (value === "et" ? "et" : "24");

export function getTimeFormat() {
  if (chosen) return chosen;
  try {
    chosen = clean(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    chosen = "24";
  }
  return chosen;
}

/** Changes every time on the page at once, without a reload. */
export function setTimeFormat(value) {
  chosen = clean(value);
  try {
    window.localStorage.setItem(STORAGE_KEY, chosen);
  } catch {
    // No storage: the choice lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

export function onTimeFormat(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The parts of the Ethiopian day, by 24-hour clock.
const partOf = (hour) => (hour < 6 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening");
const WITH_PART = {
  night: (time) => tx("{time} night", { time }),
  morning: (time) => tx("{time} morning", { time }),
  afternoon: (time) => tx("{time} afternoon", { time }),
  evening: (time) => tx("{time} evening", { time }),
};

const read = (value) => {
  const [, h, m] = /^([01]\d|2[0-3]):([0-5]\d)/.exec(value ?? "") ?? [];
  if (!h) return null;
  const hour = Number(h);
  return { saved: `${h}:${m}`, ethiopian: `${(hour + 6) % 12 || 12}:${m}`, part: partOf(hour) };
};

/** "19:00" as "19:00" or "1:00 evening"; "" when there is no time. */
export function clockLabel(value, format = getTimeFormat()) {
  const time = read(value);
  if (!time) return "";
  return format === "et" ? WITH_PART[time.part](time.ethiopian) : time.saved;
}

/** Start and end on one line, saying which clock it is. */
export function clockRange(start, end, { format = getTimeFormat(), zone = "" } = {}) {
  const from = read(start);
  if (!from) return "";
  const to = read(end);
  if (format !== "et") {
    return `${from.saved}${to ? ` – ${to.saved}` : ""}${zone ? ` (${zone})` : ""}`;
  }
  const time = !to
    ? clockLabel(start, "et")
    : from.part === to.part
      ? WITH_PART[to.part](`${from.ethiopian} – ${to.ethiopian}`)
      : `${clockLabel(start, "et")} – ${clockLabel(end, "et")}`;
  return tx("{time} (Ethiopian time)", { time });
}
