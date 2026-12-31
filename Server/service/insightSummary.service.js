// The overview numbers, each beside the period before.
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightIssue } from "../models/insightIssue.model.js";
import { PASSIVE_STEPS } from "../utils/insightNames.js";
import { dayOf } from "../utils/insightRange.js";
import { byKey, isFiltered, percent, visitMatch } from "./insightQuery.js";
import { convertedVisits, ordersByDay, orderTotals } from "./insightOrders.service.js";
import { getInsightSettings } from "./insightSettings.service.js";

const NOW_MS = 5 * 60 * 1000;
export const BOUNCE_MS = 10_000;

// One page, under 10 seconds of use, and nothing done beyond looking.
export const BOUNCED = {
  $and: [
    { $lte: [{ $ifNull: ["$pages", 0] }, 1] },
    { $lt: [{ $ifNull: ["$activeMs", 0] }, BOUNCE_MS] },
    {
      $eq: [
        { $size: { $filter: { input: { $objectToArray: { $ifNull: ["$steps", {}] } }, cond: { $not: { $in: ["$$this.k", PASSIVE_STEPS] } } } } },
        0,
      ],
    },
  ],
};

const VISIT_SUMS = {
  visits: { $sum: 1 },
  newVisits: { $sum: { $cond: [{ $eq: ["$isNew", true] }, 1, 0] } },
  views: { $sum: "$pages" },
  activeMs: { $sum: "$activeMs" },
  bounced: { $sum: { $cond: [BOUNCED, 1, 0] } },
};
const uniqueVisitors = (key) => [{ $group: { _id: { key, visitor: "$visitorId" } } }, { $group: { _id: "$_id.key", n: { $sum: 1 } } }];

async function visitStats(filters) {
  const [result] = await InsightVisit.aggregate([
    { $match: visitMatch(filters) },
    {
      $facet: {
        totals: [{ $group: { _id: null, ...VISIT_SUMS } }],
        visitors: uniqueVisitors(null),
        days: [{ $group: { _id: "$day", ...VISIT_SUMS } }],
        dayVisitors: uniqueVisitors("$day"),
      },
    },
  ]);
  return result;
}

const issuesSeen = ({ range }) => InsightIssue.countDocuments({ first: { $lt: range.to }, last: { $gte: range.from } });

async function period(filters) {
  const [stats, orders, converted, issues] = await Promise.all([
    visitStats(filters), orderTotals(filters), convertedVisits(filters), issuesSeen(filters),
  ]);
  const t = stats.totals[0] ?? {};
  const visits = t.visits ?? 0;
  const numbers = {
    visitors: stats.visitors[0]?.n ?? 0,
    visits,
    newVisits: t.newVisits ?? 0,
    returningVisits: visits - (t.newVisits ?? 0),
    views: t.views ?? 0,
    bounceRate: percent(t.bounced ?? 0, visits),
    avgActiveSeconds: visits ? Math.round(t.activeMs / visits / 1000) : 0,
    ...orders,
    conversion: percent(converted, visits),
    issues,
  };
  return { numbers, stats };
}

const daysBetween = ({ from, to }) =>
  Array.from({ length: Math.round((to - from) / 86400000) }, (_, i) => dayOf(new Date(from.getTime() + i * 86400000)));

export async function summary(filters) {
  const previous = { ...filters, range: filters.range.previous };
  const now = Date.now();
  const [{ keepVisits }, current, before, orderDays, active] = await Promise.all([
    getInsightSettings(),
    period(filters),
    period(previous),
    ordersByDay(filters),
    InsightVisit.countDocuments({
      ...visitMatch(filters),
      startedAt: { $gte: new Date(now - 86400000) },
      lastAt: { $gte: new Date(now - NOW_MS) },
    }),
  ]);
  const visitDays = byKey(current.stats.days);
  const visitorDays = byKey(current.stats.dayVisitors);
  const series = daysBetween(filters.range).map((day) => ({
    day,
    visits: visitDays.get(day)?.visits ?? 0,
    visitors: visitorDays.get(day)?.n ?? 0,
    views: visitDays.get(day)?.views ?? 0,
    bounceRate: percent(visitDays.get(day)?.bounced ?? 0, visitDays.get(day)?.visits),
    orders: orderDays.get(day)?.orders ?? 0,
    paidOrders: orderDays.get(day)?.paidOrders ?? 0,
    revenue: orderDays.get(day)?.revenue ?? 0,
  }));
  return {
    range: { from: filters.range.fromDay, to: filters.range.toDay, previousFrom: previous.range.fromDay, previousTo: previous.range.toDay },
    now: active,
    // Older days than this have counters and orders, but no visits any more.
    visitsKeptDays: filters.range.from.getTime() < now - keepVisits * 86400000 ? keepVisits : null,
    previousPartial: previous.range.to < filters.range.from,
    current: current.numbers,
    previous: before.numbers,
    series,
    // With a filter, only orders made in a tracked visit can be told apart.
    fromDatabase: isFiltered(filters) ? [] : ["orders", "paidOrders", "tickets", "revenue"],
  };
}
