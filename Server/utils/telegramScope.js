// The only routes a Telegram token may call. Anything not listed is refused,
// so a new route is closed to Telegram until someone adds it here.
const ID = "[a-f0-9]{24}";

const route = (method, pattern) => ({ method, pattern: new RegExp(`^${pattern}$`, "i") });

const SHARED = [route("GET", "/api/telegram/me"), route("PATCH", "/api/telegram/me")];

const ROUTES = {
  buyer: [
    ...SHARED,
    route("POST", "/api/telegram/checkout-link"),
    route("POST", `/api/telegram/events/${ID}/share`),
    route("POST", "/api/telegram/connect"),
    route("POST", "/api/telegram/organizer"),
    route("DELETE", "/api/telegram/connect/(buyer|organizer)"),
    route("POST", `/api/auth/ticket/${ID}/purchase`),
    route("POST", `/api/auth/ticket/${ID}/verify`),
    route("GET", "/api/auth/tickets_home"),
    route("GET", `/api/auth/tickets_home/${ID}`),
    route("GET", `/api/auth/tickets_home/${ID}/seats`),
  ],
  organizer: [
    ...SHARED,
    route("PATCH", "/api/auth/tickets/qr"),
    route("GET", "/api/auth/admin/events"),
    route("GET", "/api/auth/admin/analytics/sales"),
    route("GET", "/api/auth/admin/analytics/transactions"),
    route("POST", `/api/telegram/events/${ID}/share`),
    route("GET", "/api/telegram/organizer"),
    route("PATCH", "/api/telegram/organizer"),
    route("PUT", "/api/telegram/organizer/payment"),
    route("POST", "/api/auth/admin/addEvents"),
    route("PATCH", `/api/auth/admin/events/${ID}`),
  ],
};

export function telegramMayCall(slot, method, path) {
  const clean = String(path).split("?")[0].replace(/\/+$/, "");
  return (ROUTES[slot] ?? []).some((r) => r.method === method && r.pattern.test(clean));
}
