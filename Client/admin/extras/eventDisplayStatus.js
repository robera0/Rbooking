import { isEventEnded } from "./extrasEligibility.js";

// Seats are only "known" when the event carries its ticket list; the organizer
// list does not, so it never reports Sold Out from capacity.
const isSoldOut = (event) =>
  event.status === "sold_out" ||
  (Array.isArray(event.tickets) &&
    event.tickets.length > 0 &&
    event.tickets.every((ticket) => Number(ticket?.availableQuantity) <= 0));

// The badge shown for an event, status first and capacity last:
// deleted > cancelled > archived > ended > draft > sold out > live.
export function eventDisplayStatus(event, now = Date.now()) {
  if (!event) return { key: "live", label: "Active" };
  if (event.deletedAt) return { key: "deleted", label: "Deleted" };
  if (event.status === "cancelled") return { key: "cancelled", label: "Cancelled" };
  if (event.status === "archived") return { key: "archived", label: "Archived" };
  if (isEventEnded(event, now)) return { key: "ended", label: "Ended" };
  if (event.status === "draft") return { key: "draft", label: "Draft" };
  if (isSoldOut(event)) return { key: "sold_out", label: "Sold Out" };
  return { key: "live", label: "Active" };
}
