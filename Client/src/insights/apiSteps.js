// Buying, signing in and organizing are read from the requests the app already
// makes, so screens need no extra code and nothing is counted twice by a redraw.

// Order matters: "we could not check, Telebirr may be slow" is a slow service.
const REFUSALS = [
  ["wrong_amount", /invalid amount/i],
  ["wrong_receiver", /receiver name|not sent to the organizer|shows the money went to/i],
  ["already_used", /already been (used|verified)/i],
  ["too_old", /made before this order/i],
  ["expired", /expired|payment window ran out/i],
  ["service_slow", /may be slow|taking too long|still checking|not available right now|couldn.t reach|too many/i],
  ["not_found", /could not (verify|check)|not found|doesn.t look like|full link|link is required/i],
];

export function refusalReason(message, status) {
  const found = REFUSALS.find(([, pattern]) => pattern.test(message ?? ""));
  if (found) return found[0];
  return status === 0 || status >= 500 ? "service_slow" : "other";
}

const failReason = (message = "", status = 0) => {
  if (status === 0) return "network";
  if (status === 429) return "too_many";
  if (status >= 500) return "server";
  if (/suspend|disabled|blocked/i.test(message)) return "blocked";
  if (/already|exists|taken|duplicate/i.test(message)) return "exists";
  return /invalid|incorrect|wrong|not found|password|no paysso account/i.test(message) ? "wrong_details" : "other";
};

const step = (name, details = {}) => ({ name, details });
const succeeded = (e) => e.status >= 200 && e.status < 300;

const attempt = (tried, ok, failed, details = () => ({})) => (e) => {
  if (e.phase === "start") return tried ? [step(tried, details(e))] : [];
  if (succeeded(e)) return [step(ok)];
  return [step(failed, { reason: failReason(e.message, e.status) })];
};

const purchase = (e) => {
  if (e.phase === "start") return [step("order_start")];
  return succeeded(e) && e.orderId ? [step("order_made", { orderId: e.orderId })] : [];
};

const receipt = (e, id) => {
  if (e.phase === "start") return [step("receipt_send")];
  if (succeeded(e)) return [step("receipt_ok", { orderId: id })];
  return [step("receipt_refused", { reason: refusalReason(e.message, e.status) })];
};

const CREATING = new Set(["/admin/events/add", "tg:/eventForm"]);

// Publishing also happens from a Telegram draft's own page.
const eventWrite = (e, _id, page) => {
  const creating = CREATING.has(page);
  if (e.published && (creating || page === "tg:/sales")) {
    if (e.phase === "start") return [step("org_create_step", { step: "publish" })];
    return succeeded(e) ? [step("org_published")] : [];
  }
  const firstSave = creating && e.method === "POST" && e.phase === "end" && succeeded(e);
  return firstSave ? [step("org_create_step", { step: "draft" })] : [];
};

const after = (name, details = () => ({})) => (e) =>
  (e.phase === "end" && succeeded(e) ? [step(name, details(e))] : []);

// Ticket types added while the event is still being set up.
const ticketsAdded = (e, _id, page) =>
  (CREATING.has(page) && e.phase === "end" && succeeded(e) ? [step("org_create_step", { step: "tickets" })] : []);

const RULES = [
  ["POST", /^\/api\/auth\/ticket\/[^/]+\/purchase$/, purchase],
  ["POST", /^\/api\/auth\/ticket\/([^/]+)\/verify$/, receipt],
  ["POST", /^\/api\/auth\/login$/, attempt("signin_try", "signin_ok", "signin_fail", () => ({ method: "password" }))],
  ["POST", /^\/api\/auth\/google\/exchange$/, attempt("", "signin_ok", "signin_fail")],
  ["POST", /^\/api\/telegram\/connect$/, attempt("signin_try", "signin_ok", "signin_fail", () => ({ method: "connect" }))],
  ["POST", /^\/api\/auth\/signup\/(user|admin)$/, attempt("signup_try", "signup_ok", "signup_fail")],
  ["POST", /^\/api\/app\/login$/, attempt("signin_try", "signin_ok", "signin_fail", () => ({ method: "password" }))],
  ["POST", /^\/api\/app\/register(-organizer)?$/, attempt("signup_try", "signup_ok", "signup_fail")],
  ["POST", /^\/api\/auth\/wishlist\/add$/, after("save", (e) => ({ eventId: e.eventId }))],
  ["PATCH", /^\/api\/auth\/tickets\/qr$/, after("org_scan")],
  ["POST", /^\/api\/auth\/admin\/addEvents$/, eventWrite],
  ["PATCH", /^\/api\/auth\/admin\/events\/[^/]+$/, eventWrite],
  ["POST", /^\/api\/auth\/admin\/events\/[^/]+\/tickets$/, ticketsAdded],
];

export function stepsForApi(event, page) {
  for (const [method, pattern, rule] of RULES) {
    const found = method === event.method && pattern.exec(event.path);
    if (found) return rule(event, found[1], page);
  }
  return [];
}
