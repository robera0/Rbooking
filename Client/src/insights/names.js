// The only names the tracker may send. The server keeps its own copy in
// Server/utils/insightNames.js; names.test.js fails if the two drift apart.

export const STEPS = [
  "event_view", "tier_pick", "order_start", "order_made", "pay_view", "pay_copy", "receipt_send",
  "receipt_ok", "receipt_refused", "ticket_view", "signin_view", "signin_try", "signin_ok",
  "signin_fail", "signup_view", "signup_try", "signup_ok", "signup_fail", "org_create_start",
  "org_create_step", "org_published", "org_scan", "share", "save", "search", "filter", "language",
  "map_open", "contact",
];
export const PASSIVE_STEPS = ["event_view", "pay_view", "ticket_view", "signin_view", "signup_view"];

export const CHANNELS = ["telegram", "instagram", "facebook", "tiktok", "google", "x", "whatsapp", "direct", "other"];
export const SURFACES = ["web", "telegram", "app"];
export const DEVICE_TYPES = ["phone", "tablet", "computer"];
export const VITALS = ["LCP", "INP", "CLS", "TTFB"];
export const ISSUE_KINDS = ["js", "request", "message", "route"];
export const CONNECTIONS = ["slow-2g", "2g", "3g", "4g", "5g", "wifi", "ethernet"];

export const WEB_PAGES = [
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
export const TELEGRAM_PAGES = [
  "events", "event", "pay", "tickets", "ticket", "account", "connect", "organize", "organizer",
  "orgEvents", "eventForm", "postpone", "sales", "scan",
].map((name) => `tg:/${name}`);

export const PAGES = [...WEB_PAGES, ...TELEGRAM_PAGES, "/other"];
