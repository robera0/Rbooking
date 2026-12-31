// Combines two pieces of the same visit, counter, map or problem into a new one.

import { INSIGHT_LIMITS } from "../utils/insightLimits.js";

export const PAGES_MAX = INSIGHT_LIMITS.pagesPerVisit;
export const TIMELINE_MAX = 300;
export const EVENTS_MAX = 30;
export const ORDERS_MAX = 10;
export const VISITORS_MAX = 200;

const earlier = (a, b) => (!a || (b && b < a) ? b : a);
const later = (a, b) => (!a || (b && b > a) ? b : a);
const union = (a = [], b = [], max) => [...new Set([...a, ...b])].slice(0, max);
const addNumbers = (a = {}, b = {}) =>
  Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, (a[k] ?? 0) + (b[k] ?? 0)]));
const earliestSteps = (a = {}, b = {}) =>
  Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, earlier(a[k], b[k])]));
const pick = (a, b, isFirst) => (!a || (b && isFirst(b.at, a.at)) ? b : a);

export const mergeVisit = (a, b) =>
  !a ? b : {
    ...a,
    userId: a.userId ?? b.userId,
    role: a.role ?? b.role,
    startedAt: earlier(a.startedAt, b.startedAt),
    lastAt: later(a.lastAt, b.lastAt),
    recordingUrl: b.recordingUrl ?? a.recordingUrl,
    activeMs: a.activeMs + b.activeMs,
    pages: a.pages + b.pages,
    seen: union(a.seen, b.seen, PAGES_MAX),
    entry: pick(a.entry, b.entry, (x, y) => x < y),
    exit: pick(a.exit, b.exit, (x, y) => x >= y),
    events: union(a.events, b.events, EVENTS_MAX),
    orders: union(a.orders, b.orders, ORDERS_MAX),
    steps: earliestSteps(a.steps, b.steps),
    trouble: addNumbers(a.trouble, b.trouble),
    timeline: [...a.timeline, ...b.timeline].slice(-TIMELINE_MAX),
  };

export const countId = (r) => [r.day, r.surface, r.device, r.kind, r.page, r.key].join("|");
export const mergeCount = (a, b) => (!a ? b : { ...a, n: a.n + b.n, ms: a.ms + b.ms, n2: a.n2 + b.n2 });

export const mapId = (r) => [r.day, r.surface, r.device, r.page, r.kind].join("|");
export const mergeMap = (a, b) =>
  !a ? b : { ...a, n: a.n + b.n, height: Math.max(a.height, b.height), cells: addNumbers(a.cells, b.cells) };

export const issueId = (r) => r.fingerprint;
export const mergeIssue = (a, b) =>
  !a ? b : {
    ...a,
    count: a.count + b.count,
    first: earlier(a.first, b.first),
    last: later(a.last, b.last),
    page: b.page,
    lastRequestId: b.lastRequestId || a.lastRequestId,
    stack: b.stack || a.stack,
    visitors: union(a.visitors, b.visitors, VISITORS_MAX),
    devices: union(a.devices, b.devices, 10),
  };

/** A new Map holding `map` plus `rows`. */
export const mergeRows = (map, rows, idOf, merge) =>
  rows.reduce((out, row) => out.set(idOf(row), merge(out.get(idOf(row)), row)), new Map(map));
