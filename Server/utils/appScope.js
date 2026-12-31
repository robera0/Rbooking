// The only routes an app token may call. Anything not listed is refused, so a
// new route is closed to the app until someone adds it here.
const ID = "[a-f0-9]{24}";

const route = (method, pattern) => ({ method, pattern: new RegExp(`^${pattern}$`, "i") });

const SHARED = [
  route("GET", "/api/app/me"),
  route("PATCH", "/api/app/me"),
  route("DELETE", "/api/app/me"),
  route("POST", "/api/app/logout"),
];

const ROUTES = {
  buyer: [
    ...SHARED,
    route("POST", `/api/auth/ticket/${ID}/purchase`),
    route("POST", `/api/auth/ticket/${ID}/verify`),
    route("GET", "/api/auth/tickets_home"),
    route("GET", `/api/auth/tickets_home/${ID}`),
    route("GET", `/api/auth/tickets_home/${ID}/seats`),
    route("GET", "/api/auth/wishlist"),
    route("POST", "/api/auth/wishlist/add"),
    route("POST", "/api/auth/wishlist/remove"),
  ],
  organizer: [
    ...SHARED,
    route("PATCH", "/api/auth/tickets/qr"),
    route("GET", "/api/auth/admin/events"),
    route("GET", "/api/auth/admin/analytics/sales"),
    route("GET", "/api/auth/admin/analytics/transactions"),
    route("POST", `/api/app/organizer/events/${ID}/share`),
    route("GET", "/api/app/organizer"),
    route("PATCH", "/api/app/organizer"),
    route("PUT", "/api/app/organizer/payment"),
    route("POST", "/api/auth/admin/addEvents"),
    route("PATCH", `/api/auth/admin/events/${ID}`),
  ],
};

export function appMayCall(slot, method, path) {
  const clean = String(path).split("?")[0].replace(/\/+$/, "");
  return (ROUTES[slot] ?? []).some((r) => r.method === method && r.pattern.test(clean));
}
