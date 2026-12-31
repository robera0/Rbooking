// The title, canonical link and "do not list" mark while moving around the app.
// The first page load gets the same from public/seo/page.php, so the wording
// and rules here follow Server/utils/seo.
import { dateLocale, tx } from "../i18n/index.js";
import { eventPath, organizerPath } from "./eventLink.js";
import { venueNameOf } from "./eventLabels.js";
import { isDateTbd } from "./postponed.js";

const SITE_URL = "https://paysso.et";
const SUFFIX = " | Paysso";
const TITLE_MAX = 65;
const EVENT_ROUTE = /^\/events\/[^/]+(\/tickets\/[^/]+)?\/?$/i;

const ORGANIZER_ROUTE = /^\/organizers\/[^/]+\/?$/i;

const STATIC = {
  "/": { path: "/", title: () => tx("Events and tickets in Ethiopia") },
  "/event": { path: "/event", title: () => tx("Explore all events") },
  "/venues": { path: "/venues", title: () => tx("Event venues") },
  "/contact": { path: "/contact", title: () => tx("Contact Us") },
  "/termsandconditions": { path: "/termsAndConditions", title: () => tx("Terms and conditions") },
  "/event_sports": { path: "/event_sports", title: () => tx("Sports"), noindex: true },
};

export const isEventRoute = (pathname) => EVENT_ROUTE.test(pathname);

/** Pages whose own data gives them their title: an event or an organizer. */
export const namesItself = (pathname) => isEventRoute(pathname) || ORGANIZER_ROUTE.test(pathname);

export const organizerHead = (organizer) => ({
  title: `${truncate(tx("{name}: events and tickets", { name: organizer.organizationName }), TITLE_MAX - [...SUFFIX].length)}${SUFFIX}`,
  canonical: `${SITE_URL}${organizerPath(organizer)}`,
  noindex: false,
});

/** For every page but an event. Anything not public is not to be listed. */
export function routeHead(pathname) {
  const key = String(pathname).replace(/(.)\/$/, "$1").toLowerCase();
  const page = Object.hasOwn(STATIC, key) ? STATIC[key] : null;
  if (!page) return { title: "Paysso", canonical: "", noindex: true };
  return { title: `${page.title()}${SUFFIX}`, canonical: `${SITE_URL}${page.path}`, noindex: Boolean(page.noindex) };
}

// Cut between words, counting whole characters.
function truncate(text, max) {
  const characters = [...text];
  if (characters.length <= max) return text;
  const room = characters.slice(0, max).join("");
  const space = room.lastIndexOf(" ");
  const kept = space > 0 ? room.slice(0, space) : characters.slice(0, max - 1).join("");
  return `${kept.replace(/[\s,;:.-]+$/, "")}…`;
}

function dateText(event) {
  const start = event?.dates?.start;
  const value = start?.dateTime ?? (start?.localDate ? `${start.localDate}T12:00:00+03:00` : null);
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime()) || isDateTbd(event)) return "";
  const locale = dateLocale() === "en-US" ? "en-GB" : dateLocale();
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Addis_Ababa" });
}

function eventTitle(event) {
  const name = String(event.name ?? "").replace(/\s+/g, " ").trim() || tx("Event");
  const date = dateText(event);
  const full = `${[name, date, venueNameOf(event)].filter(Boolean).join(", ")}${SUFFIX}`;
  if ([...full].length <= TITLE_MAX) return full;
  const tail = `${date ? `, ${date}` : ""}${SUFFIX}`;
  return `${truncate(name, TITLE_MAX - [...tail].length)}${tail}`;
}

export const eventHead = (event, organizerName) => ({
  title: eventTitle(event),
  canonical: `${SITE_URL}${eventPath(event, organizerName)}`,
  noindex: event.status !== "published" || Boolean(event.deletedAt),
});

// One tag of each kind: the one the server sent is changed, or taken out.
function setTag(doc, { tag, key, name, attribute, value }) {
  const found = doc.head.querySelector(`${tag}[${key}="${name}"]`);
  if (!value) return found?.remove();
  if (found) return found.setAttribute(attribute, value);
  const made = doc.createElement(tag);
  made.setAttribute(key, name);
  made.setAttribute(attribute, value);
  doc.head.appendChild(made);
}

export function applyHead({ title, canonical, noindex }, doc = document) {
  doc.title = title;
  setTag(doc, { tag: "link", key: "rel", name: "canonical", attribute: "href", value: canonical });
  setTag(doc, { tag: "meta", key: "name", name: "robots", attribute: "content", value: noindex ? "noindex" : "" });
}
