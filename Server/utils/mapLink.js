// Google Maps links that organizers paste as a venue's name or address.
const MAX_LENGTH = 2000;
const LINK = /(?:https?:\/\/|www\.|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)\S+/gi;
const TRAILING_JUNK = /[.,;:!?)\]}"'>]+$/;
const NUMBER = "(-?\\d{1,3}(?:\\.\\d+)?)";
const PIN = new RegExp(`!3d${NUMBER}!4d${NUMBER}`);
const VIEW = new RegExp(`/@${NUMBER},${NUMBER}`);
const PAIR = new RegExp(`^${NUMBER},\\s*${NUMBER}$`);
// In a link a plus sign means a space, but a plus code (2QM6+9J2) needs its own.
const PLUS_CODE = /^([23456789CFGHJMPQRVWX]{4,8}) ([23456789CFGHJMPQRVWX]{2,3})(?=\s|,|$)/;

// Hosts and paths that belong to Google Maps. The server only ever asks these.
const isMaps = ({ hostname, pathname }) => {
  if (hostname === "maps.app.goo.gl") return true;
  if (hostname === "goo.gl") return pathname.startsWith("/maps/");
  if (/^(www\.)?google\.com(\.et)?$/.test(hostname)) return /^\/maps(\/|$)/.test(pathname);
  return /^maps\.google\.com(\.et)?$/.test(hostname) && /^\/(maps(\/|$)|$)/.test(pathname);
};

/** The link as an https Google Maps address, or null for anything else. */
export function mapUrl(text, base) {
  if (typeof text !== "string" || text.length > MAX_LENGTH || !URL.canParse(text, base)) return null;
  const url = new URL(text, base);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || !isMaps(url)) return null;
  url.protocol = "https:";
  return url.href;
}

/** The first Google Maps link in a text, or null. */
export function mapLinkIn(text) {
  if (typeof text !== "string") return null;
  for (const [found] of text.matchAll(LINK)) {
    const link = found.replace(TRAILING_JUNK, "");
    const url = mapUrl(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    if (url) return url;
  }
  return null;
}

export const withoutLinks = (text) => String(text ?? "").replace(LINK, " ").replace(/\s+/g, " ").trim();

const point = (match) => {
  if (!match) return null;
  const [, lat, lng] = match;
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat},${lng}` : null;
};

const words = (text) => {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  return point(clean.match(PAIR)) ?? (clean.replace(PLUS_CODE, "$1+$2") || null);
};

const decode = (text) => {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    return "";
  }
};

/** What to search for on the map: "lat,lng" or a place name. Null when the link does not say. */
export function placeFromMapUrl(link) {
  const url = new URL(link);
  const named = url.pathname.match(/^\/maps\/(?:place|search)\/([^/@][^/]*)/);
  return (
    point(url.pathname.match(PIN)) ??
    words(url.searchParams.get("query") ?? url.searchParams.get("q")) ??
    (named && words(decode(named[1]))) ??
    point(url.pathname.match(VIEW))
  );
}
