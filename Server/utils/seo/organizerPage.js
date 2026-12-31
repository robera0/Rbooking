// What a search engine or a link preview is told about one organizer.
import { eventPath, organizerPath } from "../eventLink.js";
import { shareImage } from "./image.js";
import { organizationJsonLd, safeJson } from "./jsonLd.js";
import { SITE_URL } from "./site.js";
import { pageTitle, scrubPrivate } from "./text.js";

const linkOf = (organizer) => (event) => ({
  href: `${SITE_URL}${eventPath(event, organizer.organizationName)}`,
  text: scrubPrivate(event.name) || "Event",
});

export function buildOrganizerPage(organizer) {
  const name = scrubPrivate(organizer.organizationName) || "Organizer";
  const url = `${SITE_URL}${organizerPath(organizer)}`;
  const description = `Events by ${name} on Paysso. See dates, places and ticket prices.`;
  const logo = organizer.avatarUrl ? shareImage([organizer.avatarUrl]).url : "";
  return {
    status: 200,
    title: pageTitle(`${name}: events and tickets`),
    description,
    canonical: url,
    image: shareImage([organizer.upcoming[0], organizer.past[0]].find(Boolean)?.pictures),
    imageAlt: name,
    ogType: "website",
    robots: "index,follow",
    jsonLd: safeJson([organizationJsonLd({ name, url, logo })]),
    body: {
      heading: name,
      lines: [description],
      links: [...organizer.upcoming, ...organizer.past].map(linkOf(organizer)),
    },
  };
}
