// The pages that are not about one event.
import { eventPath } from "../eventLink.js";
import { shareImage } from "./image.js";
import { safeJson, siteJsonLd } from "./jsonLd.js";
import { SITE_URL } from "./site.js";
import { pageTitle, scrubPrivate } from "./text.js";

const PAGES = {
  home: { path: "/", title: "Events and tickets in Ethiopia", heading: "Events in Ethiopia", description: "Find events, concerts and festivals in Ethiopia and get your tickets on Paysso." },
  events: { path: "/event", title: "Explore all events", heading: "Explore events", description: "Every event on Paysso in one list. See dates, venues and ticket prices." },
  venues: { path: "/venues", title: "Event venues", heading: "Venues", description: "Look for events by venue on Paysso." },
  contact: { path: "/contact", title: "Contact Us", heading: "Contact us", description: "Questions about an order or an event? Reach the Paysso team." },
  terms: { path: "/termsAndConditions", title: "Terms and conditions", heading: "Terms and conditions", description: "The terms for using Paysso and buying tickets." },
  // A placeholder page: not worth listing until it has something on it.
  sports: { path: "/event_sports", title: "Sports", heading: "Sports", description: "Sports events on Paysso.", robots: "noindex" },
};
export const LISTED_PATHS = Object.values(PAGES).filter((p) => !p.robots).map((p) => p.path);
// Pages whose text lists events.
export const LISTING = new Set(["home", "events"]);

const linkOf = (event) => ({ href: `${SITE_URL}${eventPath(event, event.organizerName)}`, text: scrubPrivate(event.name) || "Event" });

export function staticPage(kind, events = []) {
  const { path, title, heading, description, robots = "index,follow" } = PAGES[kind];
  return {
    status: 200,
    title: pageTitle(title),
    description,
    canonical: `${SITE_URL}${path}`,
    image: shareImage(),
    imageAlt: "Paysso",
    ogType: "website",
    robots,
    jsonLd: kind === "home" ? safeJson(siteJsonLd()) : "",
    body: { heading, lines: [description], links: events.map(linkOf) },
  };
}

export const notFoundPage = () => ({
  status: 404,
  title: pageTitle("Page not found"),
  description: "This page does not exist on Paysso.",
  canonical: "",
  image: shareImage(),
  imageAlt: "Paysso",
  ogType: "website",
  robots: "noindex",
  jsonLd: "",
  body: { heading: "Page not found", lines: [], links: [{ href: `${SITE_URL}/`, text: "All events" }] },
});
