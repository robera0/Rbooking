// Everything a search engine or a link preview is told about one event.
import { eventHasEnded } from "../eventEnded.js";
import { eventPath, organizerPath } from "../eventLink.js";
import { dateLabel, isoOf } from "./dates.js";
import { posterImage, shareImage } from "./image.js";
import { breadcrumbJsonLd, eventJsonLd, safeJson } from "./jsonLd.js";
import { SITE_NAME, SITE_URL } from "./site.js";
import { cleanLine, eventTitle, scrubPrivate, truncate } from "./text.js";

const DESCRIPTION_MAX = 160;
const NOTES = { ended: "This event has ended.", EventCancelled: "Cancelled.", EventPostponed: "Postponed.", EventRescheduled: "New date." };

// Schema.org wants the old date while the new one is unknown, and both once it is.
function whenOf(dates) {
  const start = isoOf(dates?.start);
  const end = isoOf(dates?.end);
  const before = isoOf(dates?.postponedFrom);
  const code = dates?.status?.code;
  if (code === "cancelled") return { status: "EventCancelled", startDate: start, endDate: end };
  if (code !== "postponed") return { status: "EventScheduled", startDate: start, endDate: end };
  if (dates.dateTbd === true) {
    // The stored end belongs to the first date only while the start has not moved.
    return { status: "EventPostponed", startDate: before || start, endDate: !before || before === start ? end : "" };
  }
  return { status: "EventRescheduled", startDate: start, endDate: end, previousStartDate: before === start ? "" : before };
}

const ticketFacts = (tickets) =>
  tickets
    .filter((t) => t.isActive !== false && Number.isFinite(t.price) && t.price >= 0)
    .map((t) => ({ name: cleanLine(t.name), price: t.price, soldOut: !(t.availableQuantity > 0) }));

const performersOf = (artist) =>
  [...new Set([artist?.name, ...(artist?.supporting ?? [])].map(scrubPrivate).filter(Boolean))];

function factsOf({ event, tickets, organizerName, organizerId, now }) {
  const venues = event.links?.venues;
  const when = whenOf(event.dates);
  const ended = eventHasEnded(event, now);
  const name = scrubPrivate(event.name) || "Event";
  const organizer = scrubPrivate(organizerName);
  return {
    ...when,
    endDate: when.endDate > when.startDate ? when.endDate : "",
    ended,
    name,
    organizer,
    venue: scrubPrivate(venues?.name),
    address: scrubPrivate(venues?.address),
    city: scrubPrivate(venues?.city),
    url: `${SITE_URL}${eventPath(event, organizerName)}`,
    organizerUrl: organizerId ? `${SITE_URL}${organizerPath({ _id: organizerId, organizationName: organizerName })}` : "",
    performers: performersOf(event.artist),
    closed: ended || when.status === "EventCancelled",
    // Tickets can be bought from the set sales date, or else from the day it was made.
    onSaleFrom: isoOf({ dateTime: event.sales?.public?.startDateTime ?? event.createdAt }),
    tickets: ticketFacts(tickets),
  };
}

function descriptionOf(event, facts, shownDate) {
  const note = facts.ended ? NOTES.ended : (NOTES[facts.status] ?? "");
  const fallback = `Tickets and details for ${facts.name}${shownDate ? ` on ${shownDate}` : ""}${facts.venue ? ` at ${facts.venue}` : ""} on ${SITE_NAME}.`;
  return truncate(cleanLine(`${note} ${scrubPrivate(event.desc) || fallback}`), DESCRIPTION_MAX);
}

export function buildEventPage(input) {
  const { event } = input;
  const facts = factsOf(input);
  const tbd = event.dates?.dateTbd === true && event.dates?.status?.code === "postponed";
  const shownDate = tbd ? "" : dateLabel(facts.startDate);
  const description = descriptionOf(event, facts, shownDate);
  const image = shareImage(event.pictures);
  const data = eventJsonLd({ ...facts, description, image: image.url });
  const place = [facts.venue, facts.city].filter(Boolean).join(", ");
  const when = tbd ? "Date to be announced" : shownDate;
  return {
    status: 200,
    title: eventTitle(facts.name, shownDate, facts.venue),
    description,
    canonical: facts.url,
    image,
    imageAlt: facts.name,
    // The picture the app draws first, so the browser can fetch it early.
    poster: posterImage(event.pictures),
    ogType: "website",
    robots: "index,follow",
    jsonLd: safeJson([...(data ? [data] : []), breadcrumbJsonLd(facts.name, facts.url)]),
    body: {
      heading: facts.name,
      lines: [facts.ended ? NOTES.ended : (NOTES[facts.status] ?? ""), when, place, description].filter(Boolean),
      links: [{ href: `${SITE_URL}/event`, text: "All events" }],
    },
  };
}
