// Reads one batch from the tracker. Nothing here touches the database.
//
// Body of POST /api/insights/collect (text/plain holding JSON):
// { v:1, visitId:uuid, visitorId:uuid, surface:"web"|"telegram", isNew:bool,
//   device:{type,os,browser,screen,language,connection},
//   source:{channel,referrer,utmSource,utmMedium,utmCampaign,ref},
//   activeMs: number added since the last batch, recordingUrl?: string,
//   auth?: the Telegram bearer token (sendBeacon cannot send headers; never kept),
//   items:[...] }
// Each item has k and t (milliseconds before sending, 0..86400000):
//   {k:"view",page,eventId?,entry?} {k:"leave",page} {k:"step",page,name,d:{}}
//   {k:"click"|"dead"|"rage",page,x,y,h,label,tag}   x 0..39, y 0..599 (20 px rows)
//   {k:"move",page,h,cells:{"x_y":n}} {k:"scroll",page,to:0..10}
//   {k:"section",page,name,ms} {k:"field",page,name,ms,empty} {k:"fieldLast",page,name}
//   {k:"vital",page,name:"LCP"|"INP"|"CLS"|"TTFB",value}
//   {k:"issue",page,kind:"js"|"request"|"message"|"route",text,where?,status?,requestId?,stack?}
import { CHANNELS, CONNECTIONS, DEVICE_TYPES, SURFACES, templatePath } from "../utils/insightNames.js";
import { hostOf, isUuid, matches, safeTag } from "../utils/insightClean.js";
import { INSIGHT_LIMITS } from "../utils/insightLimits.js";
import { dayOf, hourOf } from "../utils/insightRange.js";
import { counter, int, readItem } from "./insightItems.service.js";
import { capKey, LIMITS } from "./insightKeys.service.js";
import { countId, issueId, mapId, mergeCount, mergeIssue, mergeMap, mergeRows, mergeVisit } from "./insightMerge.js";

export const MAX_ITEMS = INSIGHT_LIMITS.itemsPerBatch;
export const MAX_BYTES = 48 * 1024;
const RECORDING = /^https:\/\/(eu|us)(\.i)?\.posthog\.com\/[A-Za-z0-9/_-]{1,200}$/;

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const short = (value) => (matches(/^[A-Za-z0-9 ._-]{1,20}$/, value) ? value : "");

const readDevice = (d = {}) => ({
  type: DEVICE_TYPES.includes(d?.type) ? d.type : "computer",
  os: short(d?.os),
  browser: short(d?.browser),
  screen: Math.round((int(d?.screen, 0, 10000) ?? 0) / 50) * 50,
  language: matches(/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/, d?.language) ? d.language : "",
  connection: CONNECTIONS.includes(d?.connection) ? d.connection : "",
});

const readSource = (s = {}) => ({
  channel: CHANNELS.includes(s?.channel) ? s.channel : "other",
  referrer: hostOf(s?.referrer),
  utmSource: safeTag(s?.utmSource),
  utmMedium: safeTag(s?.utmMedium),
  utmCampaign: safeTag(s?.utmCampaign),
  ref: safeTag(s?.ref, 30),
});

// A broken page can report without end; only the first few problems are read.
const fewIssues = (items) => {
  const extra = new Set(items.filter((item) => item.k === "issue").slice(INSIGHT_LIMITS.issuesPerBatch));
  return items.filter((item) => !extra.has(item));
};

// Oldest first, so "the event on screen" is known when a share or save is read.
function readItems(items, base, now) {
  const timed = fewIssues(items.slice(0, MAX_ITEMS).filter(isObject))
    .map((item) => ({ item, at: new Date(now.getTime() - (int(item.t, 0, 86400000) ?? 0)) }))
    .sort((a, b) => a.at - b.at);
  return timed.reduce((state, { item, at }) => {
    const ctx = { ...base, at, day: dayOf(at), page: templatePath(item.page), eventId: state.eventId };
    const out = readItem(item, ctx);
    return { eventId: out.viewedEvent ?? state.eventId, parts: [...state.parts, { ...out, ctx }] };
  }, { eventId: null, parts: [] }).parts;
}

// An event view may come as a view, a step, or both; it is counted once.
function eventViews(parts) {
  const tally = (field) => parts.reduce((map, p) => (p[field] ? map.set(p[field], [...(map.get(p[field]) ?? []), p.ctx]) : map), new Map());
  const views = tally("viewedEvent");
  const steps = tally("steppedEvent");
  return [...new Set([...views.keys(), ...steps.keys()])].flatMap((eventId) => {
    const list = (views.get(eventId)?.length ?? 0) >= (steps.get(eventId)?.length ?? 0) ? views.get(eventId) : steps.get(eventId);
    return list.map((ctx) => counter(ctx, "event", capKey(ctx.day, "event", eventId, LIMITS.event)));
  });
}

const emptyVisit = (body, base, at) => ({
  visitId: base.visitId,
  visitorId: body.visitorId,
  surface: base.surface,
  isNew: body.isNew === true,
  device: base.deviceInfo,
  source: readSource(body.source),
  ...(matches(RECORDING, body.recordingUrl) && { recordingUrl: body.recordingUrl }),
  startedAt: at, lastAt: at, activeMs: 0, pages: 0, seen: [], entry: null, exit: null,
  events: [], orders: [], steps: {}, trouble: { rage: 0, dead: 0, errors: 0, retries: 0 }, timeline: [],
});

const visitPart = (part, empty) => ({
  ...empty,
  startedAt: part.ctx.at,
  lastAt: part.ctx.at,
  pages: part.pages ?? 0,
  seen: part.seen ?? [],
  entry: part.entry ?? null,
  exit: part.entry ?? null,
  events: part.events ?? [],
  steps: part.steps ?? {},
  trouble: { ...empty.trouble, ...part.trouble },
  timeline: part.timeline ?? [],
});

/** null for a batch that cannot be trusted at all. */
export function parseBatch(body, { now = new Date() } = {}) {
  if (!isObject(body) || body.v !== 1 || !Array.isArray(body.items)) return null;
  if (!isUuid(body.visitId) || !isUuid(body.visitorId) || !SURFACES.includes(body.surface)) return null;
  const deviceInfo = readDevice(body.device);
  const base = {
    visitId: body.visitId, surface: body.surface, device: deviceInfo.type, connection: deviceInfo.connection, deviceInfo,
  };
  const parts = readItems(body.items, base, now);
  const empty = emptyVisit(body, base, now);
  const activeMs = int(body.activeMs, 0, 600000) ?? 0;
  const merged = parts.length ? parts.map((p) => visitPart(p, empty)).reduce(mergeVisit) : empty;
  const visit = { ...merged, activeMs, day: dayOf(merged.startedAt), hour: hourOf(merged.startedAt) };

  const last = parts.at(-1)?.ctx;
  // The page on screen gets the time, even when nothing else happened.
  const page = typeof body.page === "string" ? templatePath(body.page) : last?.page;
  const onPage = { ...base, day: last?.day ?? dayOf(now), page };
  const timeOnPage = page && activeMs ? [counter(onPage, "view", "", { n: 0, ms: activeMs })] : [];
  const rows = (field) => parts.flatMap((p) => p[field] ?? []);
  const counts = [...rows("counts"), ...eventViews(parts), ...timeOnPage];
  return {
    visit,
    counts: [...mergeRows(new Map(), counts, countId, mergeCount).values()],
    maps: [...mergeRows(new Map(), rows("maps"), mapId, mergeMap).values()],
    issues: [...mergeRows(new Map(), rows("issues"), issueId, mergeIssue).values()],
    orderClaims: [...new Set(parts.map((p) => p.orderClaim).filter(Boolean))].slice(0, 3),
  };
}

