// Turns one line of the application log into what happened, in plain words.
const ROUTES = [
  [/\/login$/, "signin", "Signed in", "Sign-in failed"],
  [/\/signup\//, "signin", "Account created", "Sign-up failed"],
  [/\/(forgot|reset)-password$/, "signin", "Password reset step", "Password reset failed"],
  [/\/logout$/, "signin", "Signed out", "Sign-out failed"],
  [/\/purchase$/, "payments", "Order placed", "Order could not be placed"],
  [/\/verify$/, "payments", "Payment checked", "Payment check failed"],
  [/\/door-sale$/, "payments", "Door sale", "Door sale failed"],
  [/\/(scan|tickets\/qr)$/, "scans", "Ticket scanned", "Scan refused"],
  [/\/super_admin\//, "admin", "Admin action", "Admin action failed"],
  [/\/admin\//, "organizer", "Organizer change", "Organizer change failed"],
];
export const CATEGORIES = ["payments", "signin", "scans", "admin", "organizer", "system", "other"];

const make = (entry, category, outcome, title, detail) => ({
  time: entry.time,
  category,
  outcome,
  title,
  detail: detail || "",
  userId: entry.user?.id || entry.userId || "",
  // Searched but not shown: what the entry was about.
  ref: [entry.path, entry.ref, entry.orderNo, entry.body?.email].filter(Boolean).join(" "),
  requestId: entry.requestId || "",
});

function describeRequest(entry) {
  const failed = entry.status >= 400;
  // Looking at a page is not activity, unless it failed.
  if (!failed && entry.method === "GET") return null;
  const route = entry.route || entry.path || "";
  if (/\/tokens$/.test(route)) return null;
  // A page asking before anyone signed in (or after the session ran out).
  if (entry.status === 401 && entry.method === "GET") return null;
  const match = ROUTES.find(([pattern]) => pattern.test(route));
  const [, category, success, failure] = match || [null, "other", `${entry.method} ${route}`, `Failed: ${entry.method} ${route}`];
  // Successful admin actions come from the audit log, which says what changed.
  if (!failed && category === "admin") return null;
  const made = make(entry, category, failed ? "failed" : "success", failed ? failure : success,
    [entry.ref, failed ? entry.message || `Error ${entry.status}` : ""].filter(Boolean).join(" · "));
  // Nobody is signed in yet when a sign-in fails; show the address tried.
  return category === "signin" && entry.body?.email ? { ...made, who: entry.body.email } : made;
}

export function describeEntry(entry) {
  if (entry.event === "request") return describeRequest(entry);
  if (entry.event === "order.expired") {
    return make(entry, "payments", "failed", "Order expired unpaid", `${entry.orderNo} · ${entry.amount} Birr`);
  }
  if (entry.level !== "error") return null;
  if (entry.event === "outgoing") {
    return make(entry, "system", "failed", "An outside service did not answer", `${entry.url} · ${entry.reason || entry.status}`);
  }
  const printed = entry.args?.map((a) => (typeof a === "string" ? a : a?.message || "")).join(" ");
  return make(entry, "system", "failed", entry.event === "crash" ? "Server crashed" : "Server error",
    entry.error?.message || printed);
}
