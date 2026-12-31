// Interest and sales for each event, and what people searched for.
import mongoose from "mongoose";
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { Event } from "../models/events.model.js";
import { byKey, dayMatch, percent, round2, visitMatch } from "./insightQuery.js";
import { ordersByEvent } from "./insightOrders.service.js";

const counted = (filters, kind) =>
  InsightCount.aggregate([
    { $match: dayMatch(filters, { kind }) },
    { $group: { _id: "$key", n: { $sum: "$n" } } },
  ]);

const eventVisits = (filters) =>
  InsightVisit.aggregate([
    { $match: visitMatch(filters) },
    { $unwind: "$events" },
    { $group: { _id: "$events", n: { $sum: 1 } } },
  ]);

export async function events(filters) {
  const [views, shares, saves, visits, orders] = await Promise.all([
    counted(filters, "event"), counted(filters, "eventShare"), counted(filters, "eventSave"),
    eventVisits(filters), ordersByEvent(filters),
  ]);
  const maps = { views: byKey(views), shares: byKey(shares), saves: byKey(saves), visits: byKey(visits), orders: byKey(orders) };
  const ids = [...new Set(Object.values(maps).flatMap((m) => [...m.keys()]))].filter((id) => mongoose.isValidObjectId(id));
  // Made-up ids are dropped here: only real events are listed.
  const found = await Event.find({ _id: { $in: ids } }).select("name").lean();
  const rows = found.map(({ _id, name }) => {
    const id = String(_id);
    const order = maps.orders.get(id) ?? { orders: 0, paidOrders: 0, onlinePaid: 0, revenue: 0 };
    const seen = maps.visits.get(id)?.n ?? 0;
    return {
      eventId: id,
      name: name || "Untitled event",
      views: maps.views.get(id)?.n ?? 0,
      visits: seen,
      ordersStarted: order.orders,
      paidOrders: order.paidOrders,
      revenue: round2(order.revenue),
      viewToPaid: seen ? Math.min(100, percent(order.onlinePaid, seen)) : null,
      shares: maps.shares.get(id)?.n ?? 0,
      saves: maps.saves.get(id)?.n ?? 0,
    };
  });
  return { events: rows.sort((a, b) => b.views - a.views || b.revenue - a.revenue).slice(0, 200) };
}

export async function searches(filters) {
  const rows = await InsightCount.aggregate([
    { $match: dayMatch(filters, { kind: { $in: ["search", "searchEmpty"] } }) },
    {
      $group: {
        _id: "$key",
        times: { $sum: { $cond: [{ $eq: ["$kind", "search"] }, "$n", 0] } },
        noResults: { $sum: { $cond: [{ $eq: ["$kind", "searchEmpty"] }, "$n", 0] } },
      },
    },
    { $sort: { times: -1, _id: 1 } },
    { $limit: 200 },
  ]);
  return { searches: rows.map((row) => ({ term: row._id, times: row.times, noResults: row.noResults })) };
}
