// What is sent to the event routes. A save replaces whole fields, so anything
// stored that the form does not show is sent back as it was, and fields the app
// does not have at all (policies, amenities, artist...) are never sent.
import { buildDatesPayload } from "../../src/lib/eventForm.js";
import { filledTickets, ticketPrice } from "./eventModel.js";

const TIMEZONE = "Africa/Addis_Ababa";

const venueOf = (form) => ({ name: form.venue.trim(), city: form.city.trim() });

const priceRanges = (form) =>
  filledTickets(form).map((t) => ({
    ...(t.ticketId && { ticketId: t.ticketId }),
    type: t.name.trim(),
    currency: "ETB",
    min: Number(ticketPrice(t)),
    max: Number(ticketPrice(t)),
    capacity: Number(t.capacity),
    isActive: t.isActive,
  }));

// Stored date fields that are not on the form, such as `access`. The server
// owns the postponement ones.
const keptDates = ({ start, end, postponedFrom, dateTbd, status, ...rest } = {}) => rest;

export const datesFor = (form, stored) => ({
  ...keptDates(stored),
  ...buildDatesPayload(form),
  timezone: TIMEZONE,
  status: { code: "onsale" },
});

export const createFields = (form) => ({
  type: form.type,
  name: form.name.trim(),
  desc: form.description,
  locale: "ETH",
  links: {
    self: { href: `/events/${form.name.trim().toLowerCase().replace(/\s+/g, "-")}` },
    attractions: [],
    venues: venueOf(form),
  },
  dates: datesFor(form),
  status: "draft",
});

export const updateFields = (form, event, { publish, existingPictures }) => ({
  name: form.name.trim(),
  desc: form.description,
  links: { ...event.links, venues: { ...event.links?.venues, ...venueOf(form) } },
  dates: datesFor(form, event.dates),
  priceRanges: priceRanges(form),
  existingPictures,
  ...(publish && { status: "published" }),
});

export const publishFields = (event) => ({ status: "published", existingPictures: event.pictures ?? [] });

export const cancelFields = (event) => ({ status: "cancelled", existingPictures: event.pictures ?? [] });

/** `parts` are the new date; with `dateTbd` the old one stays. */
export const postponeFields = (event, parts, dateTbd) => ({
  dates: { ...datesFor(parts, event.dates), postponement: { postponed: true, dateTbd } },
  existingPictures: event.pictures ?? [],
});

export function toFormData(fields, photo) {
  const body = new FormData();
  Object.entries(fields).forEach(([name, value]) =>
    body.append(name, typeof value === "string" ? value : JSON.stringify(value)),
  );
  if (photo) body.append("pictures", photo);
  return body;
}
