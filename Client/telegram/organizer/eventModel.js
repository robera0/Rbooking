// The create and edit form's values, to and from what the server stores.
import { datePartsFromEvent, pushEndWithStart } from "../../src/lib/eventForm.js";
import { isDateTbd } from "../../src/lib/postponed.js";

const HOUR = 3_600_000;
export const DEFAULT_HOURS = 3;

let keys = 0;
const nextKey = () => `t${(keys += 1)}`;

export const newTicket = () => ({ key: nextKey(), name: "", price: "", free: false, capacity: "", sold: 0, isActive: true });

export const isBlankTicket = (t) => !t.ticketId && !t.name.trim() && !t.price && !t.free && !t.capacity;

export const filledTickets = (form) => form.tickets.filter((t) => !isBlankTicket(t));

export const ticketPrice = (ticket) => (ticket.free ? "0" : ticket.price.trim());

export const emptyForm = () => ({
  type: "generic",
  name: "",
  venue: "",
  city: "",
  description: "",
  startD: "",
  startT: "",
  endD: "",
  endT: "",
  endAuto: true,
  dateTbd: false,
  tickets: [newTicket()],
  photo: null,
  pictures: [],
});

// A switched-off leftover with the same name as a live ticket would make every
// save fail, so only the live one is shown (as on the website).
const visible = (tickets) => {
  const live = new Set(tickets.filter((t) => t.isActive !== false).map((t) => t.name.trim().toLowerCase()));
  return tickets.filter((t) => t.isActive !== false || !live.has(t.name.trim().toLowerCase()));
};

const fromStored = (t) => ({
  key: nextKey(),
  ticketId: t._id,
  name: t.name ?? "",
  price: Number(t.price) > 0 ? String(t.price) : "",
  free: Number(t.price) === 0,
  capacity: String(t.totalQuantity ?? 0),
  sold: Math.max(0, (t.totalQuantity ?? 0) - (t.availableQuantity ?? t.totalQuantity ?? 0)),
  isActive: t.isActive !== false,
});

export const formFromEvent = (event, tickets = []) => ({
  type: event.type || "generic",
  name: event.name ?? "",
  venue: event.links?.venues?.name ?? "",
  city: event.links?.venues?.city ?? "",
  description: event.desc ?? "",
  ...datePartsFromEvent(event.dates),
  endAuto: false,
  dateTbd: isDateTbd(event),
  tickets: visible(tickets).map(fromStored),
  photo: null,
  pictures: event.pictures ?? [],
});

/** True when an event has a ticket that costs money. */
export const isPaidEvent = (event) => (event.priceRanges ?? []).some((tier) => tier.isActive !== false && tier.min > 0);

/** A paid draft that cannot go on sale until Paysso approves its organizer. */
export const isWaiting = (event, approval) =>
  approval?.state === "waiting" && event.status === "draft" && isPaidEvent(event);

/** `hours` after a date and time, as wall-clock parts. */
export function addHours(date, time, hours) {
  const moment = new Date(Date.parse(`${date}T${time}:00Z`) + hours * HOUR).toISOString();
  return { d: moment.slice(0, 10), t: moment.slice(11, 16) };
}

/** A change to the date fields. The end follows the start until it is typed. */
export function withDates(form, patch) {
  const next = { ...form, ...patch };
  if ("endD" in patch || "endT" in patch) return { ...next, endAuto: !next.endD && !next.endT };
  if (next.endAuto && next.startD && next.startT) {
    const end = addHours(next.startD, next.startT, DEFAULT_HOURS);
    return { ...next, endD: end.d, endT: end.t };
  }
  return pushEndWithStart(next);
}

/** True when the form no longer matches what it started as. */
export function isChanged(initial, form) {
  const plain = ({ photo, endAuto, tickets, ...rest }) =>
    JSON.stringify([rest, tickets.map(({ key, ...ticket }) => ticket), photo?.name ?? "", photo?.size ?? 0]);
  return plain(initial) !== plain(form);
}
