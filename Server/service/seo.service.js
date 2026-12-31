// Public data for search engines. Only published, not deleted events, and only
// the fields a visitor already sees.
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { eventPath, organizerPath } from "../utils/eventLink.js";
import { publicOrganizer } from "./organizerPage.service.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { eventStart } from "../utils/eventStart.js";
import { buildEventPage } from "../utils/seo/eventPage.js";
import { buildOrganizerPage } from "../utils/seo/organizerPage.js";
import { LISTED_PATHS, LISTING, notFoundPage, staticPage } from "../utils/seo/pages.js";
import { parsePath } from "../utils/seo/paths.js";
import { buildSitemap } from "../utils/seo/sitemap.js";
import { SITE_URL } from "../utils/seo/site.js";

const PAGE_MS = 5 * 60 * 1000;
const SITEMAP_MS = 10 * 60 * 1000;
const DB_MS = 1500;
const LIST_MAX = 50;
// Keeps the sitemap under the 200 kB the website accepts.
const SITEMAP_MAX = 800;
const PUBLIC = { status: "published", deletedAt: null };
const EVENT_FIELDS = "name desc pictures dates links.venues adminId artist sales.public createdAt updatedAt";

export function createTtlCache({ ttlMs, max, now = Date.now }) {
  const entries = new Map();
  const get = (key, load) => {
    const found = entries.get(key);
    if (found && now() < found.until) return found.value;
    entries.delete(key);
    // A Map keeps insertion order, so the first key is the oldest.
    if (entries.size >= max) entries.delete(entries.keys().next().value);
    // The promise is kept, so many requests at once ask the database once.
    const value = load();
    entries.set(key, { value, until: now() + ttlMs });
    value.catch(() => entries.delete(key));
    return value;
  };
  return { get, clear: () => entries.clear(), size: () => entries.size };
}

const pages = createTtlCache({ ttlMs: PAGE_MS, max: 1000 });
const sitemaps = createTtlCache({ ttlMs: SITEMAP_MS, max: 1 });
export const clearSeoCache = () => [pages, sitemaps].forEach((cache) => cache.clear());

// The website waits two seconds at most, so a slow database gets an error.
function inTime(work) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The database is too slow")), DB_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

// Older events hold the user's id in place of the profile's.
async function organizerNames(events) {
  const ids = events.map((e) => e.adminId).filter(Boolean);
  const profiles = await AdminProfile.find({ $or: [{ _id: { $in: ids } }, { userId: { $in: ids } }] })
    .select("organizationName userId")
    .lean();
  const owners = new Map(profiles.flatMap((p) => [[String(p.userId), p], [String(p._id), p]]));
  return events.map((e) => {
    const owner = owners.get(String(e.adminId));
    return { ...e, organizerName: owner?.organizationName, organizerId: owner && String(owner._id) };
  });
}

const publicEvents = async (limit) =>
  organizerNames(await Event.find(PUBLIC).select("name dates adminId updatedAt").sort({ createdAt: -1 }).limit(limit).lean());

async function upcoming() {
  const startOf = (event) => eventStart(event)?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return (await publicEvents(SITEMAP_MAX))
    .filter((event) => !eventHasEnded(event))
    .sort((a, b) => startOf(a) - startOf(b))
    .slice(0, LIST_MAX);
}

async function eventPageById(id) {
  const event = await Event.findOne({ _id: id, ...PUBLIC }).select(EVENT_FIELDS).lean();
  if (!event) return notFoundPage();
  const [[named], tickets] = await Promise.all([
    organizerNames([event]),
    TicketModel.find({ eventId: id }).select("name price availableQuantity isActive").lean(),
  ]);
  return buildEventPage({ event, tickets, organizerName: named.organizerName, organizerId: named.organizerId, now: Date.now() });
}

async function organizerPageById(id) {
  const organizer = await publicOrganizer(id);
  return organizer ? buildOrganizerPage(organizer) : notFoundPage();
}

export async function seoPage(path) {
  const { kind, id } = parsePath(path);
  if (kind === "unknown") return notFoundPage();
  const load = async () => {
    if (kind === "event") return eventPageById(id);
    if (kind === "organizer") return organizerPageById(id);
    return staticPage(kind, LISTING.has(kind) ? await upcoming() : []);
  };
  return pages.get(`${kind}:${id ?? ""}`, () => inTime(load()));
}

async function sitemap() {
  const events = await publicEvents(SITEMAP_MAX);
  const organizers = new Map(
    events.filter((e) => e.organizerId).map((e) => [e.organizerId, organizerPath({ _id: e.organizerId, organizationName: e.organizerName })]),
  );
  return buildSitemap([
    ...LISTED_PATHS.map((path) => ({ loc: `${SITE_URL}${path}` })),
    ...events.map((e) => ({ loc: `${SITE_URL}${eventPath(e, e.organizerName)}`, lastmod: e.updatedAt })),
    ...[...organizers.values()].map((path) => ({ loc: `${SITE_URL}${path}` })),
  ]);
}

export const seoSitemap = () => sitemaps.get("all", () => inTime(sitemap()));
