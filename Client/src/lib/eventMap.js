// Where an event is, in words and on a map. Organizers often paste a Google
// Maps link as the venue's name or address: it is used for the map, not shown.
const LINK = /(?:https?:\/\/|www\.|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)\S+/gi;
const TRAILING_JUNK = /[.,;:!?)\]}"'>]+$/;
const MAPS =
  /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.com(\.et)?\/maps([/?]|$)|maps\.google\.com(\.et)?(\/maps)?([/?]|$))/i;

export const withoutLinks = (text) => String(text ?? "").replace(LINK, " ").replace(/\s+/g, " ").trim();

const linkIn = (text) =>
  (String(text ?? "").match(LINK) ?? [])
    .map((link) => link.replace(TRAILING_JUNK, "").replace(/^http:/i, "https:"))
    .map((link) => (/^https:/i.test(link) ? link : `https://${link}`))
    .find((link) => MAPS.test(link)) ?? null;

const venueOf = (event) => event?.links?.venues ?? {};
const unique = (parts) => [...new Set(parts.filter(Boolean))].join(", ");

export const mapLinkOf = (event) => linkIn(venueOf(event).name) ?? linkIn(venueOf(event).address);
export const addressOf = (event) => withoutLinks(venueOf(event).address);

/** "Ama Park, Hawassa". The address stands in for a name that is only a link. */
export const venueText = (event) => {
  const { name, city } = venueOf(event);
  return unique([withoutLinks(name) || addressOf(event), withoutLinks(city)]);
};

/**
 * { embedUrl, openUrl } for the map, or null when nothing is known. `place` is
 * where the pasted link leads, as the server found it.
 */
export function eventMap(event, place) {
  const { name, city } = venueOf(event);
  const link = mapLinkOf(event);
  const written = unique([withoutLinks(name), addressOf(event), withoutLinks(city)]);
  const query = encodeURIComponent(place || written);
  if (!query) return link ? { embedUrl: null, openUrl: link } : null;
  return {
    embedUrl: `https://www.google.com/maps?q=${query}&z=16&output=embed`,
    openUrl: link ?? `https://www.google.com/maps/search/?api=1&query=${query}`,
  };
}
