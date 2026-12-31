// The database writes for a flush. Updates are atomic, so batches of one visit
// may arrive out of order or through two server processes.
import mongoose from "mongoose";
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { InsightMap } from "../models/insightMap.model.js";
import { InsightIssue } from "../models/insightIssue.model.js";
import { TIMEZONE } from "../utils/insightRange.js";
import { countId, mapId } from "./insightMerge.js";
import { EVENTS_MAX, ORDERS_MAX, PAGES_MAX, TIMELINE_MAX, VISITORS_MAX } from "./insightMerge.js";

// In a pipeline a text starting with "$" means a field, so values are literals.
const lit = (value) => ({ $literal: value });
const first = (field, value) => ({ $ifNull: [`$${field}`, lit(value)] });
const sum = (field, n) => ({ $add: [{ $ifNull: [`$${field}`, 0] }, n] });
const list = (field) => ({ $ifNull: [`$${field}`, []] });
const unionOf = (field, values, max) => ({ $slice: [{ $setUnion: [list(field), lit(values)] }, max] });

// Keep the page of the earliest (or latest) view seen so far.
const edge = (name, view, isBetter) => {
  if (!view) return {};
  const better = { $or: [{ $eq: [{ $ifNull: [`$${name}At`, null] }, null] }, { [isBetter]: [lit(view.at), `$${name}At`] }] };
  return {
    [name]: { $cond: [better, lit(view.page), `$${name}`] },
    [`${name}At`]: { $cond: [better, lit(view.at), `$${name}At`] },
  };
};

const visitSet = (v) => {
  const startedAt = { $min: ["$startedAt", lit(v.startedAt)] };
  return {
    visitorId: first("visitorId", v.visitorId),
    surface: first("surface", v.surface),
    isNew: first("isNew", v.isNew),
    device: first("device", v.device),
    source: first("source", v.source),
    ...(v.userId && { userId: first("userId", new mongoose.Types.ObjectId(v.userId)), role: first("role", v.role ?? "") }),
    ...(v.recordingUrl && { recordingUrl: lit(v.recordingUrl) }),
    startedAt,
    lastAt: { $max: ["$lastAt", lit(v.lastAt)] },
    day: { $dateToString: { format: "%Y-%m-%d", date: startedAt, timezone: TIMEZONE } },
    hour: { $hour: { date: startedAt, timezone: TIMEZONE } },
    activeMs: sum("activeMs", v.activeMs),
    pages: sum("pages", v.pages),
    seen: unionOf("seen", v.seen, PAGES_MAX),
    ...edge("entry", v.entry, "$lt"),
    ...edge("exit", v.exit, "$gte"),
    events: unionOf("events", v.events, EVENTS_MAX),
    orders: unionOf("orders", v.orders.map((id) => new mongoose.Types.ObjectId(id)), ORDERS_MAX),
    ...Object.fromEntries(Object.entries(v.steps).map(([name, at]) => [`steps.${name}`, { $min: [`$steps.${name}`, lit(at)] }])),
    ...Object.fromEntries(Object.entries(v.trouble).map(([name, n]) => [`trouble.${name}`, sum(`trouble.${name}`, n)])),
    timeline: { $slice: [{ $concatArrays: [list("timeline"), lit(v.timeline)] }, -TIMELINE_MAX] },
  };
};

export const visitOp = (v) => ({
  updateOne: { filter: { visitId: v.visitId }, update: [{ $set: visitSet(v) }], upsert: true },
});

export const countOp = (row) => {
  const { n, ms, n2, ...about } = row;
  return { updateOne: { filter: { _id: countId(row) }, update: { $setOnInsert: about, $inc: { n, ms, n2 } }, upsert: true } };
};

export const mapOp = (row) => {
  const { n, cells, height, ...about } = row;
  const inc = Object.fromEntries(Object.entries(cells).map(([cell, count]) => [`cells.${cell}`, count]));
  return {
    updateOne: { filter: { _id: mapId(row) }, update: { $setOnInsert: about, $inc: { n, ...inc }, $max: { height } }, upsert: true },
  };
};

export const issueOp = (i) => ({
  updateOne: {
    filter: { fingerprint: i.fingerprint },
    upsert: true,
    update: [
      {
        $set: {
          kind: first("kind", i.kind),
          text: first("text", i.text),
          where: first("where", i.where),
          status: first("status", i.status),
          page: lit(i.page),
          count: sum("count", i.count),
          visitors: unionOf("visitors", i.visitors, VISITORS_MAX),
          devices: unionOf("devices", i.devices, 10),
          first: { $min: ["$first", lit(i.first)] },
          last: { $max: ["$last", lit(i.last)] },
          lastRequestId: i.lastRequestId ? lit(i.lastRequestId) : first("lastRequestId", ""),
          stack: i.stack ? lit(i.stack) : first("stack", ""),
          // A fixed problem that happens again is open again.
          state: {
            $cond: [
              { $and: [{ $eq: ["$state", "fixed"] }, { $gt: [lit(i.last), "$fixedAt"] }] },
              "open",
              { $ifNull: ["$state", "open"] },
            ],
          },
        },
      },
      { $set: { visitorCount: { $size: "$visitors" } } },
    ],
  },
});

const write = (model, rows, op) =>
  (rows.length ? model.collection.bulkWrite(rows.map(op), { ordered: false }) : null);

export async function writeAll({ visits, counts, maps, issues }) {
  const results = await Promise.allSettled([
    write(InsightVisit, visits, visitOp),
    write(InsightCount, counts, countOp),
    write(InsightMap, maps, mapOp),
    write(InsightIssue, issues, issueOp),
  ]);
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}
