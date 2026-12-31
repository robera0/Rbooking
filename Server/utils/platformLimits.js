// Every platform rule a super admin can change. The default is the value that
// used to be fixed in the code. The admin screen is built from this list.
const limit = (key, group, label, unit, fallback, min, max, help) => ({
  key, group, label, unit, default: fallback, min, max, help,
});

export const LIMIT_FIELDS = [
  limit("freeTicketsPerEvent", "Tickets & orders", "Free tickets per person", "tickets", 4, 1, 100, "Per person, per free event."),
  limit("holdMinutes", "Tickets & orders", "Time to pay", "minutes", 30, 5, 1440, "An unpaid order releases its seats after this."),
  limit("keepExpiredDays", "Tickets & orders", "Keep expired orders", "days", 14, 1, 365, "They can still be approved by hand until removed."),
  limit("overpayBirr", "Tickets & orders", "Allowed round-up payment", "Birr", 5, 0, 99, "Accepts a payment rounded up to the next 100 if it is at most this much over."),
  limit("featuredCount", "Tickets & orders", "Featured events shown", "events", 4, 1, 20, "On the website's front page."),
  limit("invitationMax", "Gate & door sale", "Invitations per request", "guests", 20, 1, 500, ""),
  limit("gateGraceHours", "Gate & door sale", "Late entry after an event ends", "hours", 3, 0, 48, "After this, tickets are refused because the event has passed."),
  limit("pendingOrdersPerEvent", "Tickets & orders", "Unpaid orders per buyer", "per event", 3, 1, 20, "Stops one person holding many seats without paying."),
  limit("paymentBeforeOrderHours", "Tickets & orders", "Payment made before the order", "hours", 2, 0, 168, "An online receipt older than the order by more than this is refused."),
  limit("doorReceiptHours", "Gate & door sale", "Door-sale receipt age", "hours", 24, 1, 168, "An older receipt is not accepted at the gate."),
  limit("doorMaxTickets", "Gate & door sale", "Tickets per door sale", "tickets", 20, 1, 100, ""),
  limit("loginAttempts", "Security & limits", "Sign-in attempts", "per 15 min", 20, 5, 500, "Per network address."),
  limit("scansPerMinute", "Security & limits", "Gate scans", "per minute", 120, 30, 2000, "Per network address."),
  limit("logKeepDays", "Security & limits", "Keep server logs", "days", 30, 7, 365, ""),
];

export const DEFAULT_LIMITS = Object.freeze(
  Object.fromEntries(LIMIT_FIELDS.map((f) => [f.key, f.default])),
);

const allowed = (field, value) =>
  Number.isInteger(value) && value >= field.min && value <= field.max;

/** Stored values over the defaults; anything missing or out of range is ignored. */
export const resolveLimits = (stored) =>
  Object.fromEntries(
    LIMIT_FIELDS.map((f) => [f.key, allowed(f, stored?.[f.key]) ? stored[f.key] : f.default]),
  );

export function validateLimits(patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { error: "Nothing to change" };
  }
  for (const [key, value] of Object.entries(patch)) {
    const field = LIMIT_FIELDS.find((f) => f.key === key);
    if (!field) return { error: `Unknown setting: ${key}` };
    if (!allowed(field, value)) {
      return { error: `${field.label} must be a whole number from ${field.min} to ${field.max}` };
    }
  }
  return { values: { ...patch } };
}
