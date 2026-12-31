// Where visits come from and what they spend.
import { InsightVisit } from "../models/insightVisit.model.js";
import { isFiltered, percent, round2, visitMatch } from "./insightQuery.js";
import { claimedOrders, orderTotals } from "./insightOrders.service.js";
import { BOUNCED } from "./insightSummary.service.js";

export const NOT_TRACKED = "Not tracked";
const DIMENSIONS = { channels: "channel", campaigns: "utmCampaign", referrers: "referrer", refs: "ref" };

// One list per dimension, visits without that value left out.
const facets = (prefix, group) =>
  Object.fromEntries(Object.entries(DIMENSIONS).map(([name, field]) => [
    name,
    [{ $match: { [`${prefix}${field}`]: { $nin: ["", null] } } }, ...group(`$${prefix}${field}`)],
  ]));

const visitsBy = (filters) =>
  InsightVisit.aggregate([
    { $match: visitMatch(filters) },
    {
      $facet: facets("source.", (key) => [{
        $group: {
          _id: key,
          visits: { $sum: 1 },
          eventViews: { $sum: { $size: { $ifNull: ["$events", []] } } },
          bounced: { $sum: { $cond: [BOUNCED, 1, 0] } },
        },
      }]),
    },
  ]);

const paid = { $eq: ["$order.status", "paid"] };
const ordersBy = (filters) =>
  InsightVisit.aggregate([
    ...claimedOrders(filters),
    {
      $facet: facets("visit.source.", (key) => [
        {
          $group: {
            _id: key,
            ordersStarted: { $sum: 1 },
            paidOrders: { $sum: { $cond: [paid, 1, 0] } },
            revenue: { $sum: { $cond: [{ $in: ["$order.status", ["paid", "refunded"]] }, "$order.totalAmount", 0] } },
            // Conversion only counts visits that started in the period.
            buyers: {
              $addToSet: {
                $cond: [{ $and: [paid, { $gte: ["$visit.startedAt", filters.range.from] }] }, "$visit.visitId", "$$REMOVE"],
              },
            },
          },
        },
        { $set: { converted: { $size: "$buyers" } } },
        { $unset: "buyers" },
      ]),
    },
  ]);

function rows(visits, orders) {
  const money = new Map(orders.map((o) => [o._id, o]));
  const seen = new Map(visits.map((v) => [v._id, v]));
  return [...new Set([...seen.keys(), ...money.keys()])]
    .map((name) => {
      const v = seen.get(name) ?? { visits: 0, eventViews: 0, bounced: 0 };
      const o = money.get(name) ?? { ordersStarted: 0, paidOrders: 0, revenue: 0, converted: 0 };
      return {
        name,
        visits: v.visits,
        eventViews: v.eventViews,
        ordersStarted: o.ordersStarted,
        paidOrders: o.paidOrders,
        revenue: round2(o.revenue),
        conversion: Math.min(100, percent(o.converted, v.visits)),
        bounceRate: percent(v.bounced, v.visits),
      };
    })
    .sort((a, b) => b.visits - a.visits || b.revenue - a.revenue)
    .slice(0, 100);
}

// What the tracked rows do not explain, so the columns add up to the truth.
const missing = (totals, channels) => ({
  name: NOT_TRACKED,
  visits: null,
  eventViews: null,
  ordersStarted: totals.ordersStarted - channels.reduce((s, r) => s + r.ordersStarted, 0),
  paidOrders: totals.paidOrders - channels.reduce((s, r) => s + r.paidOrders, 0),
  revenue: round2(totals.revenue - channels.reduce((s, r) => s + r.revenue, 0)),
  conversion: null,
  bounceRate: null,
});

export async function sources(filters) {
  const [[visits], [orders], total] = await Promise.all([visitsBy(filters), ordersBy(filters), orderTotals(filters)]);
  const lists = Object.fromEntries(Object.keys(DIMENSIONS).map((name) => [name, rows(visits[name], orders[name])]));
  const totals = { ordersStarted: total.orders, paidOrders: total.paidOrders, revenue: total.revenue };
  const extra = isFiltered(filters) ? null : missing(totals, lists.channels);
  const channels = extra && (extra.ordersStarted || extra.revenue) ? [...lists.channels, extra] : lists.channels;
  return { ...lists, channels, totals };
}
