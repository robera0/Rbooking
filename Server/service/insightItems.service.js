// Turns one tracker item into what it adds: a piece of the visit, counters,
// map cells or a problem. Anything not on the allowlist adds nothing.
import crypto from "node:crypto";
import mongoose from "mongoose";
import { CONNECTIONS, ISSUE_KINDS, POOR, STEPS, VITALS } from "../utils/insightNames.js";
import { cleanStack, cleanText, cleanWhere, matches, safeLabel } from "../utils/insightClean.js";
import { INSIGHT_LIMITS } from "../utils/insightLimits.js";
import { capKey, LIMITS, OTHER } from "./insightKeys.service.js";

const WORD = /^[A-Za-z0-9_-]{1,40}$/;
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const CELL = /^(\d{1,2})_(\d{1,3})$/;
const RETRIES = ["receipt_refused", "signin_fail", "signup_fail"];

export const int = (value, min, max) =>
  (Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : null);
export const eventIdOf = (value) =>
  (typeof value === "string" && /^[a-f0-9]{24}$/i.test(value) && mongoose.isValidObjectId(value) ? value.toLowerCase() : null);
// A long run of digits could be a phone or account number, so it is never a name.
const personal = (value) => /\d{5}/.test(value);
const word = (value) => (matches(WORD, value) && !personal(value) ? value : "");

export const counter = (ctx, kind, key = "", values = {}, page = ctx.page) =>
  ({ day: ctx.day, surface: ctx.surface, device: ctx.device, kind, page, key, n: 1, ms: 0, n2: 0, ...values });
const cellMap = (ctx, kind, cells, height, n = 1) =>
  ({ day: ctx.day, surface: ctx.surface, device: ctx.device, page: ctx.page, kind, cells, height, n });
const line = (ctx, kind, name = "", detail = "") =>
  ({ at: ctx.at, kind, page: ctx.page, name, detail: detail.slice(0, INSIGHT_LIMITS.detailLength) });
const height = (value) => int(value, 0, INSIGHT_LIMITS.pageHeight) ?? 0;

const capped = (ctx, group, key, limit) => capKey(ctx.day, group, key, limit);

const view = (item, ctx) => {
  const eventId = eventIdOf(item.eventId);
  return {
    pages: 1,
    seen: [ctx.page],
    entry: { page: ctx.page, at: ctx.at },
    events: eventId ? [eventId] : [],
    viewedEvent: eventId,
    counts: [counter(ctx, "view")],
    timeline: [line(ctx, "view")],
  };
};

// What each step may carry, and the counters it adds.
const stepExtras = {
  receipt_refused: (d) => ({ key: word(d.reason) }),
  signin_fail: (d) => ({ key: word(d.reason) }),
  signup_fail: (d) => ({ key: word(d.reason) }),
  signin_try: (d) => ({ key: word(d.method) }),
  org_create_step: (d) => ({ key: word(d.step) }),
  share: (d) => ({ key: word(d.how), kind: "share", eventKind: "eventShare" }),
  save: () => ({ key: "", eventKind: "eventSave" }),
  filter: (d) => ({ key: safeLabel(d.name), kind: "filter" }),
  language: (d) => ({ key: ["en", "am"].includes(d.to) ? d.to : "", kind: "language" }),
};

const searchCounts = (d, ctx) => {
  const term = safeLabel(d.term).toLowerCase();
  if (!term) return { detail: "", counts: [] };
  const key = capped(ctx, "search", term);
  const empty = int(d.results, 0, 1e6) === 0;
  return {
    detail: empty ? `${term} (nothing found)` : term,
    counts: [counter(ctx, "search", key, {}, ""), ...(empty ? [counter(ctx, "searchEmpty", key, {}, "")] : [])],
  };
};

const step = (item, ctx) => {
  if (!STEPS.includes(item.name)) return {};
  const d = item.d && typeof item.d === "object" ? item.d : {};
  const extra = stepExtras[item.name]?.(d) ?? { key: "" };
  const key = extra.key && capped(ctx, `step:${item.name}`, extra.key);
  const search = item.name === "search" ? searchCounts(d, ctx) : { detail: "", counts: [] };
  const eventId = eventIdOf(d.eventId) ?? (extra.eventKind ? ctx.eventId : null);
  return {
    steps: { [item.name]: ctx.at },
    events: eventId ? [eventId] : [],
    steppedEvent: item.name === "event_view" ? eventId : null,
    orderClaim: item.name === "order_made" ? eventIdOf(d.orderId) : null,
    trouble: RETRIES.includes(item.name) ? { retries: 1 } : {},
    timeline: [line(ctx, "step", item.name, search.detail || key || "")],
    counts: [
      counter(ctx, "step", item.name),
      ...(key ? [counter(ctx, "step", `${item.name}:${key}`)] : []),
      ...(key && extra.kind ? [counter(ctx, extra.kind, key)] : []),
      ...(extra.eventKind && eventId ? [counter(ctx, extra.eventKind, capped(ctx, "event", eventId, LIMITS.event))] : []),
      ...search.counts,
    ],
  };
};

const press = (item, ctx) => {
  const x = int(item.x, -1, 40);
  const y = int(item.y, -1, 600);
  if (x === null || y === null || x < 0 || x > 39 || y < 0 || y > 599) return {};
  const tag = matches(/^[a-z][a-z0-9-]{0,19}$/, item.tag) ? item.tag : "element";
  const label = capped(ctx, `button:${ctx.page}`, safeLabel(item.label) || `<${tag}>`);
  const trouble = item.k !== "click";
  return {
    trouble: trouble ? { [item.k]: 1 } : {},
    maps: [cellMap(ctx, item.k, { [`${x}_${y}`]: 1 }, height(item.h))],
    counts: [counter(ctx, "button", label, trouble ? { n: 0, n2: 1 } : {})],
    timeline: [line(ctx, item.k, label)],
  };
};

const move = (item, ctx) => {
  const cells = Object.entries(item.cells && typeof item.cells === "object" ? item.cells : {})
    .slice(0, 1000)
    .flatMap(([name, count]) => {
      const at = CELL.exec(name);
      const n = int(count, 0, 1000);
      return at && Number(at[1]) <= 39 && Number(at[2]) <= 599 && n ? [[`${Number(at[1])}_${Number(at[2])}`, n]] : [];
    });
  if (!cells.length) return {};
  const total = cells.reduce((sum, [, n]) => sum + n, 0);
  return { maps: [cellMap(ctx, "move", Object.fromEntries(cells), height(item.h), total)] };
};

const scroll = (item, ctx) => {
  const to = int(item.to, 0, 10);
  return to === null ? {} : { maps: [cellMap(ctx, "scroll", { [`0_${to}`]: 1 }, 0)] };
};

const named = (kind) => (item, ctx) => {
  if (!matches(NAME, item.name) || personal(item.name)) return {};
  const key = capped(ctx, `${kind}:${ctx.page}`, item.name);
  const ms = int(item.ms, 0, 1800000) ?? 0;
  const values = { section: { ms }, field: { ms, n2: item.empty === true ? 1 : 0 }, fieldLast: {} }[kind];
  return { counts: [counter(ctx, kind, key, values)] };
};

const vital = (item, ctx) => {
  if (!VITALS.includes(item.name) || !Number.isFinite(item.value) || item.value < 0) return {};
  // Layout shift is a small decimal; it is kept times 1000.
  const raw = item.name === "CLS" && item.value < 10 ? item.value * 1000 : item.value;
  const values = { ms: int(raw, 0, 600000), n2: raw > POOR[item.name] ? 1 : 0 };
  const connection = CONNECTIONS.includes(ctx.connection) ? ctx.connection : "unknown";
  return { counts: [counter(ctx, "vital", item.name, values), counter(ctx, "netVital", `${connection}:${item.name}`, values, "")] };
};

const issue = (item, ctx) => {
  const text = cleanText(item.text, 200);
  if (!ISSUE_KINDS.includes(item.kind) || !text) return {};
  const where = cleanWhere(item.where);
  const status = int(item.status, 0, 599) ?? 0;
  const fingerprint = crypto.createHash("sha1").update([item.kind, text, where, status].join("|")).digest("hex");
  const known = capped(ctx, "issue", fingerprint, LIMITS.issue) !== OTHER;
  const requestId = matches(/^[a-f0-9]{12}$/, item.requestId) ? item.requestId : "";
  return {
    trouble: { errors: 1 },
    timeline: [line(ctx, "issue", item.kind, text)],
    issues: known ? [{
      fingerprint, kind: item.kind, text, page: ctx.page, where, status, count: 1, visitors: [ctx.visitId],
      first: ctx.at, last: ctx.at, lastRequestId: requestId, devices: [ctx.device], stack: cleanStack(item.stack),
    }] : [],
  };
};

const HANDLERS = {
  view, step, click: press, dead: press, rage: press, move, scroll,
  section: named("section"), field: named("field"), fieldLast: named("fieldLast"), vital, issue,
};

export const readItem = (item, ctx) => (Object.hasOwn(HANDLERS, item.k) ? HANDLERS[item.k](item, ctx) : {});
