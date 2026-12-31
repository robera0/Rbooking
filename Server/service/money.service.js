// The one calculation of what was sold, refunded, earned by the platform and
// owed to each organizer. Every money screen reads from here.
import mongoose from "mongoose";
import { AdminProfile } from "../models/adminProfile.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { getPlatformSetting } from "../models/platformSetting.model.js";

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export const platformRate = async () =>
  Number((await getPlatformSetting())?.commissionRate ?? 0.1);

/** The rate an organizer is charged; `adminRef` may be a profile or user id. */
export async function organizerRate(adminRef) {
  const profile = adminRef
    ? await AdminProfile.findOne({ $or: [{ _id: adminRef }, { userId: adminRef }] }).select("commissionRate").lean()
    : null;
  return profile?.commissionRate ?? platformRate();
}

const inRange = (field, from, to) =>
  from && to ? { $and: [{ $gte: [field, from] }, { $lt: [field, to] }] } : true;

// Sales count in the period they were bought, refunds in the period they were
// made. A refunded order was still sold, so it stays in gross.
async function ticketTotals({ from, to, tierIds }) {
  const sold = inRange("$purchasedAt", from, to);
  const refunded = {
    $and: [{ $eq: ["$status", "refunded"] }, inRange({ $ifNull: ["$refundedAt", "$updatedAt"] }, from, to)],
  };
  const stillPaid = { $and: [sold, { $eq: ["$status", "paid"] }] };
  return UserTicketModel.aggregate([
    { $match: { status: { $in: ["paid", "refunded"] }, ...(tierIds && { ticketId: { $in: tierIds } }) } },
    {
      $group: {
        _id: { ticket: "$ticketId", rate: "$commissionRate" },
        gross: { $sum: { $cond: [sold, "$totalAmount", 0] } },
        refunded: { $sum: { $cond: [refunded, { $ifNull: ["$refundAmount", "$totalAmount"] }, 0] } },
        refundCount: { $sum: { $cond: [refunded, 1, 0] } },
        orders: { $sum: { $cond: [stillPaid, 1, 0] } },
        tickets: { $sum: { $cond: [stillPaid, "$quantity", 0] } },
      },
    },
  ]);
}

async function organizersByTicket(ticketIds) {
  const rows = await TicketModel.aggregate([
    { $match: { _id: { $in: ticketIds } } },
    { $lookup: { from: "events", localField: "eventId", foreignField: "_id", as: "event" } },
    { $set: { adminRef: { $arrayElemAt: ["$event.adminId", 0] } } },
    { $project: { adminRef: 1 } },
  ]);
  const refs = rows.map((row) => row.adminRef).filter(Boolean);
  const profiles = await AdminProfile.find({ $or: [{ _id: { $in: refs } }, { userId: { $in: refs } }] })
    .select("userId organizationName email commissionRate")
    .lean();
  // Older events store the organizer's user id instead of the profile id.
  const byRef = new Map(profiles.flatMap((p) => [[String(p._id), p], [String(p.userId), p]]));
  return new Map(rows.map((row) => [String(row._id), byRef.get(String(row.adminRef)) ?? null]));
}

const FIELDS = ["gross", "refunded", "refundCount", "orders", "tickets", "commission"];

export function sumMoney(rows) {
  const total = Object.fromEntries(FIELDS.map((key) => [key, round2(rows.reduce((sum, row) => sum + row[key], 0))]));
  return { ...total, net: round2(total.gross - total.refunded - total.commission) };
}

/** One row per organizer. Without `from`/`to` the figures are all-time. */
export async function moneyByOrganizer({ from, to, organizerId } = {}) {
  const tierIds = organizerId ? await organizerTierIds(organizerId) : null;
  const totals = await ticketTotals({ from, to, tierIds });
  const owners = await organizersByTicket(totals.map((row) => row._id.ticket));
  const fallback = await platformRate();

  const grouped = totals.reduce((map, row) => {
    const profile = owners.get(String(row._id.ticket));
    const key = profile ? String(profile._id) : "";
    const rate = row._id.rate ?? profile?.commissionRate ?? fallback;
    const current = map.get(key) ?? {
      organizerId: key,
      name: profile?.organizationName || "Unassigned",
      email: profile?.email || "",
      commissionRate: profile?.commissionRate ?? fallback,
      ...Object.fromEntries(FIELDS.map((field) => [field, 0])),
    };
    const added = { ...row, commission: (row.gross - row.refunded) * rate };
    return map.set(key, {
      ...current,
      ...Object.fromEntries(FIELDS.map((field) => [field, current[field] + added[field]])),
    });
  }, new Map());

  return [...grouped.values()].map((row) => ({ ...row, ...sumMoney([row]) }));
}

async function organizerTierIds(organizerId) {
  const profile = await AdminProfile.findById(organizerId).select("userId").lean();
  const refs = [new mongoose.Types.ObjectId(String(organizerId)), profile?.userId].filter(Boolean);
  const events = await mongoose.model("Event").find({ adminId: { $in: refs } }).select("_id").lean();
  return TicketModel.find({ eventId: { $in: events.map((e) => e._id) } }).distinct("_id");
}
