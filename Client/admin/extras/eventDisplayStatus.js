import { isEventEnded } from "./extrasEligibility.js";
import { isPostponed } from "../../src/lib/postponed.js";

// Sold out comes from the sales figures the organizer list carries
// (`sales.soldOut`), from an explicit status, or from a known ticket list.
const isSoldOut = (event) =>
  event.status === "sold_out" ||
  event.sales?.soldOut === true ||
  (Array.isArray(event.tickets) &&
    event.tickets.length > 0 &&
    event.tickets.every((ticket) => Number(ticket?.availableQuantity) <= 0));

// The badge shown for an event, status first and capacity last:
// deleted > cancelled > archived > postponed > ended > draft > sold out > live.
export function eventDisplayStatus(event, now = Date.now()) {
  if (!event) return { key: "live", label: "Active" };
  if (event.deletedAt) return { key: "deleted", label: "Deleted" };
  if (event.status === "cancelled") return { key: "cancelled", label: "Cancelled" };
  if (event.status === "archived") return { key: "archived", label: "Archived" };
  if (isPostponed(event)) return { key: "postponed", label: "Postponed" };
  if (isEventEnded(event, now)) return { key: "ended", label: "Ended" };
  if (event.status === "draft") return { key: "draft", label: "Draft" };
  if (isSoldOut(event)) return { key: "sold_out", label: "Sold Out" };
  return { key: "live", label: "Active" };
}
