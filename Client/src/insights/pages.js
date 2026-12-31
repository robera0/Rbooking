// Turns a real address into a page from the fixed list, so no ids leave the browser.
import { PAGES, WEB_PAGES } from "./names.js";

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

const KNOWN = new Set(PAGES);
const ID_END = /[a-f0-9]{24}$/i;

// Fixed words are tried before ":id" slots, so /club/rsvp/ticket is not a club.
const slots = (template) => template.split(":").length;
const PATTERNS = [...WEB_PAGES]
  .filter((t) => t.includes(":"))
  .sort((a, b) => slots(a) - slots(b))
  .map((template) => ({ template, parts: template.split("/") }));

const fits = (part, value) =>
  part.startsWith(":") ? /^[\w-]{1,120}$/.test(value) && ID_END.test(value) : part === value;

export function templatePath(value) {
  if (typeof value !== "string" || value.length > 300) return "/other";
  const path = value.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
  if (KNOWN.has(path)) return path;
  const parts = path.split("/");
  const match = PATTERNS.find((p) => p.parts.length === parts.length && p.parts.every((part, i) => fits(part, parts[i])));
  return match ? match.template : "/other";
}

export const eventIdOfPath = (path) =>
  String(path).match(/^\/events\/[^/?#]*?([a-f0-9]{24})(?=[/?#]|$)/i)?.[1] ?? "";

// Pages that show names, tickets, money or an organizer's work.
const PRIVATE = /^(\/admin|\/account|\/tickets_home|\/google-auth|\/complete-profile|\/club\/rsvp\/ticket|\/other)/;
const PRIVATE_TELEGRAM = /^tg:\/(pay|tickets|ticket|account|connect|organize|organizer|orgEvents|eventForm|postpone|sales|scan)$/;
// Where passwords are typed or a sign-in key is in the address.
const SIGNING_IN =
  /^(\/login|\/sign_up|\/forgot-password|\/reset-password|\/google-auth|\/complete-profile|\/club\/register|\/admin\/(login|register)|\/other)$/;

export const isPrivatePage = (page) => PRIVATE.test(page) || PRIVATE_TELEGRAM.test(page);
export const neverRecord = (page) => SIGNING_IN.test(page);

const VIEW_STEPS = {
  "/tickets_home/verify/:userTicketId": "pay_view",
  "tg:/pay": "pay_view",
  "/tickets_home/:ticketId": "ticket_view",
  "/tickets_home/:eventId/:ticketId": "ticket_view",
  "tg:/ticket": "ticket_view",
  "/login": "signin_view",
  "/sign_up": "signup_view",
  "/admin/events/add": "org_create_start",
};

/** The steps that opening a page is, as [name, details]. */
export function viewSteps(page, eventId = "") {
  if ((page.startsWith("/events/") || page === "tg:/event") && eventId) return [["event_view", { eventId }]];
  // The Telegram form with an event id is editing, not creating.
  if (page === "tg:/eventForm") return eventId ? [] : [["org_create_start", {}]];
  return has(VIEW_STEPS, page) ? [[VIEW_STEPS[page], {}]] : [];
}
