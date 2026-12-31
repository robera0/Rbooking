// Orders and money. The true figures come from the orders themselves, counted
// the same way as the Overview (service/money.service.js): revenue is every
// order bought in the period that was paid, refunded ones included.
import { UserTicketModel } from "../models/userTicket.model.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { TIMEZONE } from "../utils/insightRange.js";
import { isFiltered, round2, visitMatch } from "./insightQuery.js";

const EARLIER_MS = 7 * 24 * 60 * 60 * 1000;
const inPeriod = (range) => ({ $gte: range.from, $lt: range.to });

/**
 * Each order a visit made, once, credited to the first visit that claimed it.
 * The result is one row per order: {order, visit}.
 */
export function claimedOrders(filters) {
  const { range } = filters;
  const startedAt = { $gte: new Date(range.from.getTime() - EARLIER_MS), $lt: range.to };
  return [
    { $match: { ...visitMatch(filters), startedAt, "orders.0": { $exists: true } } },
    { $sort: { startedAt: 1 } },
    { $project: { visitId: 1, orders: 1, source: 1, startedAt: 1 } },
    { $unwind: "$orders" },
    { $group: { _id: "$orders", visit: { $first: "$$ROOT" } } },
    { $lookup: { from: UserTicketModel.collection.name, localField: "_id", foreignField: "_id", as: "order" } },
    { $unwind: "$order" },
    { $match: { "order.purchasedAt": inPeriod(range) } },
  ];
}

// The orders of the period as documents. With a website/Telegram or
// phone/computer filter only tracked orders can be told apart.
const orderDocs = (filters, stages) =>
  (isFiltered(filters)
    ? InsightVisit.aggregate([...claimedOrders(filters), { $replaceRoot: { newRoot: "$order" } }, ...stages])
    : UserTicketModel.aggregate([{ $match: { purchasedAt: inPeriod(filters.range) } }, ...stages]));

const isPaid = { $eq: ["$status", "paid"] };
export const sums = {
  orders: { $sum: 1 },
  paidOrders: { $sum: { $cond: [isPaid, 1, 0] } },
  onlinePaid: { $sum: { $cond: [{ $and: [isPaid, { $ne: ["$channel", "door"] }] }, 1, 0] } },
  tickets: { $sum: { $cond: [isPaid, "$quantity", 0] } },
  revenue: { $sum: { $cond: [{ $in: ["$status", ["paid", "refunded"]] }, "$totalAmount", 0] } },
};

const clean = (row = {}) => ({
  orders: row.orders ?? 0,
  paidOrders: row.paidOrders ?? 0,
  tickets: row.tickets ?? 0,
  revenue: round2(row.revenue),
});

export async function orderTotals(filters) {
  const [row] = await orderDocs(filters, [{ $group: { _id: null, ...sums } }]);
  return clean(row);
}

export async function ordersByDay(filters) {
  const day = { $dateToString: { format: "%Y-%m-%d", date: "$purchasedAt", timezone: TIMEZONE } };
  const rows = await orderDocs(filters, [{ $group: { _id: day, ...sums } }]);
  return new Map(rows.map((row) => [row._id, clean(row)]));
}

export const ordersByEvent = (filters) =>
  orderDocs(filters, [
    { $lookup: { from: "tickets", localField: "ticketId", foreignField: "_id", as: "tier" } },
    { $unwind: "$tier" },
    { $set: { eventId: "$tier.eventId" } },
    { $group: { _id: "$eventId", ...sums } },
  ]);

/** Paid orders by weekday (Monday first) and hour. Door sales are left out. */
export async function orderGrid(filters) {
  const at = { date: "$purchasedAt", timezone: TIMEZONE };
  return orderDocs(filters, [
    { $match: { status: { $in: ["paid", "refunded"] }, channel: { $ne: "door" } } },
    { $group: { _id: { day: { $isoDayOfWeek: at }, hour: { $hour: at } }, n: { $sum: 1 } } },
  ]);
}

/** Visits of this period that ended in at least one paid order. */
export async function convertedVisits(filters) {
  const [row] = await InsightVisit.aggregate([
    ...claimedOrders(filters),
    { $match: { "order.status": "paid", "visit.startedAt": { $gte: filters.range.from } } },
    { $group: { _id: "$visit.visitId" } },
    { $count: "n" },
  ]);
  return row?.n ?? 0;
}
