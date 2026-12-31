// Which page an address is, matching the app's router (which ignores capitals
// and a closing slash).
const STATIC = new Map([
  ["/", "home"],
  ["/event", "events"],
  ["/venues", "venues"],
  ["/contact", "contact"],
  ["/termsandconditions", "terms"],
  ["/event_sports", "sports"],
]);
const EVENT = /^\/events\/(?:[^/]*-)?([a-f0-9]{24})(?:\/tickets\/[^/]+)?$/i;
const ORGANIZER = /^\/organizers\/(?:[^/]*-)?([a-f0-9]{24})$/i;
const MAX_LENGTH = 300;

export function parsePath(value) {
  const unknown = { kind: "unknown" };
  if (typeof value !== "string" || value.length > MAX_LENGTH || !value.startsWith("/")) return unknown;
  const path = value.split(/[?#]/)[0].replace(/(.)\/$/, "$1");
  const kind = STATIC.get(path.toLowerCase());
  if (kind) return { kind };
  const id = path.match(EVENT)?.[1];
  if (id) return { kind: "event", id: id.toLowerCase() };
  const organizer = path.match(ORGANIZER)?.[1];
  return organizer ? { kind: "organizer", id: organizer.toLowerCase() } : unknown;
}
