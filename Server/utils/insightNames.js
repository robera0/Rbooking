// The only names the server accepts from the tracker. The browser keeps the
// same lists in Client/src/insights/names.js; keep the two the same.

export const STEPS = [
  "event_view", "tier_pick", "order_start", "order_made", "pay_view", "pay_copy", "receipt_send",
  "receipt_ok", "receipt_refused", "ticket_view", "signin_view", "signin_try", "signin_ok",
  "signin_fail", "signup_view", "signup_try", "signup_ok", "signup_fail", "org_create_start",
  "org_create_step", "org_published", "org_scan", "share", "save", "search", "filter", "language",
  "map_open", "contact",
];

// Only opening a page. These do not stop a visit from counting as bounced.
export const PASSIVE_STEPS = ["event_view", "pay_view", "ticket_view", "signin_view", "signup_view"];

export const CHANNELS = ["telegram", "instagram", "facebook", "tiktok", "google", "x", "whatsapp", "direct", "other"];
export const SURFACES = ["web", "telegram", "app"];
export const DEVICE_TYPES = ["phone", "tablet", "computer"];
export const VITALS = ["LCP", "INP", "CLS", "TTFB"];
export const ISSUE_KINDS = ["js", "request", "message", "route"];
export const CONNECTIONS = ["slow-2g", "2g", "3g", "4g", "5g", "wifi", "ethernet"];

// Above these a page speed counts as poor (CLS is sent times 1000).
export const POOR = { LCP: 4000, INP: 500, CLS: 250, TTFB: 1800 };

const WEB_PAGES = [
  "/", "/google-auth", "/complete-profile", "/login", "/forgot-password", "/reset-password",
  "/sign_up", "/termsAndConditions", "/event", "/venues", "/contact", "/event_sports",
  "/events/:eventId", "/events/:eventId/tickets/:ticketId", "/organizers/:organizerId",
  "/club/register", "/club/rsvp", "/club/rsvp/ticket", "/club/rsvp/:clubId",
  "/tickets_home", "/tickets_home/verify/:userTicketId", "/tickets_home/:ticketId",
  "/tickets_home/:eventId/:ticketId", "/account", "/account/favorites", "/account/setting",
  "/admin", "/admin/register", "/admin/login", "/admin/home", "/admin/events", "/admin/events/add",
  "/admin/events/:eventId", "/admin/events/:eventId/extras", "/admin/events/:eventId/sales",
  "/admin/events/:eventId/responses", "/admin/events/:eventId/qr",
  "/admin/events/:eventId/invitation_qr", "/admin/door-sale", "/admin/ticket/qr",
  "/admin/club", "/admin/club/floor", "/admin/club/reservations", "/admin/orders",
  "/admin/orders/:orderId", "/admin/referrals", "/admin/reports", "/admin/payment",
  "/admin/profile", "/admin/payment-settings", "/admin/setting",
];
const TELEGRAM_PAGES = [
  "events", "event", "pay", "tickets", "ticket", "account", "connect", "organize", "organizer",
  "orgEvents", "eventForm", "postpone", "sales", "scan",
].map((name) => `tg:/${name}`);

export const PAGES = [...WEB_PAGES, ...TELEGRAM_PAGES, "/other"];
const KNOWN = new Set(PAGES);

// Fixed words are tried before ":id" slots, so /club/rsvp/ticket is not a club.
const slots = (template) => template.split(":").length;
const PATTERNS = [...WEB_PAGES]
  .filter((t) => t.includes(":"))
  .sort((a, b) => slots(a) - slots(b))
  .map((template) => ({ template, parts: template.split("/") }));

/** A page from the fixed list, or "/other". Accepts a template or a real path. */
export function templatePath(value) {
  if (typeof value !== "string" || value.length > 300) return "/other";
  const path = value.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
  if (KNOWN.has(path)) return path;
  const parts = path.split("/");
  const match = PATTERNS.find(
    (p) => p.parts.length === parts.length &&
      p.parts.every((part, i) => (part.startsWith(":") ? /^[\w-]{1,120}$/.test(parts[i]) && /[a-f0-9]{24}$/i.test(parts[i]) : part === parts[i])),
  );
  return match ? match.template : "/other";
}
