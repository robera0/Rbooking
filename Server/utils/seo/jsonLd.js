// Structured data for search engines (schema.org), built only from stored facts.
import { LOGO_URL, SITE_NAME, SITE_URL } from "./site.js";

const CONTEXT = "https://schema.org";
const UNSAFE = /[<>&\u2028\u2029]/g;

// Written so it can sit inside a <script> tag without ending it.
export const safeJson = (value) =>
  JSON.stringify(value).replace(UNSAFE, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

export const siteJsonLd = () => [
  { "@context": CONTEXT, "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/`, logo: LOGO_URL },
  { "@context": CONTEXT, "@type": "WebSite", name: SITE_NAME, url: `${SITE_URL}/` },
];

export const breadcrumbJsonLd = (name, url) => ({
  "@context": CONTEXT,
  "@type": "BreadcrumbList",
  itemListElement: [
    { name: "Home", item: `${SITE_URL}/` },
    { name: "Events", item: `${SITE_URL}/event` },
    { name, item: url },
  ].map((entry, index) => ({ "@type": "ListItem", position: index + 1, ...entry })),
});

const placeOf = ({ venue, address, city }) => {
  const name = venue || address || city;
  if (!name) return undefined;
  return {
    "@type": "Place",
    name,
    address: { "@type": "PostalAddress", ...(address && { streetAddress: address }), ...(city && { addressLocality: city }), addressCountry: "ET" },
  };
};

const availabilityOf = (ticket, closed) => {
  // An ended or cancelled event keeps its prices, but nothing can be bought.
  if (closed) return "OutOfStock";
  return ticket.soldOut ? "SoldOut" : "InStock";
};

const offersOf = ({ tickets, url, closed, onSaleFrom }) =>
  tickets.map((ticket) => ({
    "@type": "Offer",
    name: ticket.name,
    price: ticket.price,
    priceCurrency: "ETB",
    availability: `${CONTEXT}/${availabilityOf(ticket, closed)}`,
    ...(onSaleFrom && { validFrom: onSaleFrom }),
    url,
  }));

export const organizationJsonLd = ({ name, url, logo }) => ({
  "@context": CONTEXT,
  "@type": "Organization",
  name,
  url,
  ...(logo && { logo }),
});

/** `facts` comes from eventPage.js. Without a start date there is no Event. */
export function eventJsonLd(facts) {
  if (!facts.startDate) return null;
  const location = placeOf(facts);
  return {
    "@context": CONTEXT,
    "@type": "Event",
    name: facts.name,
    startDate: facts.startDate,
    ...(facts.endDate && { endDate: facts.endDate }),
    ...(facts.previousStartDate && { previousStartDate: facts.previousStartDate }),
    eventStatus: `${CONTEXT}/${facts.status}`,
    eventAttendanceMode: `${CONTEXT}/OfflineEventAttendanceMode`,
    ...(location && { location }),
    image: [facts.image],
    description: facts.description,
    url: facts.url,
    ...(facts.tickets.length && { offers: offersOf(facts) }),
    // Only when the organizer named somebody: a made-up performer is worse than none.
    ...(facts.performers.length && { performer: facts.performers.map((name) => ({ "@type": "PerformingGroup", name })) }),
    ...(facts.organizer && {
      organizer: { "@type": "Organization", name: facts.organizer, ...(facts.organizerUrl && { url: facts.organizerUrl }) },
    }),
  };
}
