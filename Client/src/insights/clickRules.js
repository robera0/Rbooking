// The rules for clicks, kept apart from the page so they can be tested.
import { cleanLabel } from "./clean.js";

const clamp = (value, max) => Math.min(max, Math.max(0, value));

export const cellOf = (pageX, pageY, width) => ({
  x: clamp(Math.floor((pageX / Math.max(1, width)) * 40), 39),
  y: clamp(Math.floor(pageY / 20), 599),
});

/** Rage is three clicks within a second inside 30 px; then counting restarts. */
export function addClick(recent, click) {
  const near = recent.filter((c) => click.at - c.at <= 1000 && Math.hypot(c.x - click.x, c.y - click.y) <= 30);
  if (near.length >= 2) return { recent: [], rage: true };
  return { recent: [...recent.filter((c) => click.at - c.at <= 1000), click], rage: false };
}

// What one press changes on the page shows up within this time.
const ANSWER_MS = 400;

/** Changing by itself just before the click, and not because of an earlier click. */
export const movedAlone = (change, clicks, clickAt) =>
  change.at < clickAt && change.at > clickAt - 1500 &&
  !clicks.some((at) => at < clickAt && change.at >= at && change.at <= at + ANSWER_MS);

const PRESS_TAGS = new Set(["a", "button", "summary"]);
const speaks = (d) => PRESS_TAGS.has(d.tag) || d.role === "button" || d.role === "tab";

export function labelFor(d) {
  if (d.inPrivate) return "";
  if (d.track) return cleanLabel(d.track);
  const text = speaks(d) ? d.text : "";
  // On private pages only the fixed words of a menu are read.
  if (d.privatePage) return d.inNav ? cleanLabel(text) : "";
  return cleanLabel(d.aria || text);
}

const FORM_TAGS = new Set(["input", "select", "textarea", "label", "option"]);

/** Whether a person would expect something to happen on this page. */
export const looksPressable = (d) =>
  !d.outside && !FORM_TAGS.has(d.tag) && (speaks(d) || d.tag === "img" || Boolean(d.pointer) || Boolean(d.card));

/** Half of it is on screen, or it fills half the screen. */
export function isSeen(rect, viewport) {
  const visible = Math.min(rect.bottom, viewport) - Math.max(rect.top, 0);
  const height = rect.bottom - rect.top;
  return height > 0 && (visible >= height * 0.5 || visible >= viewport * 0.5);
}
