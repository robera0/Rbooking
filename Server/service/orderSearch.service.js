// Turns the order filters and search box into a query on orders alone, so the
// list is filtered and paged before anything is joined to it.
import mongoose from "mongoose";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserModel } from "../models/user.model.js";

const oid = (value) => new mongoose.Types.ObjectId(String(value));
const tiersOf = async (eventFilter) => {
  const events = await Event.find(eventFilter).distinct("_id");
  return TicketModel.find({ eventId: { $in: events } }).distinct("_id");
};

async function searchClause(q, regex) {
  const [emails, profiles, tierIds] = await Promise.all([
    UserModel.find({ email: regex }).distinct("_id"),
    ProfileModel.find({ $or: [{ fullName: regex }, { phone: regex }] }).distinct("userId"),
    tiersOf({ name: regex }),
  ]);
  return [
    { orderNo: regex },
    { phone: regex },
    { referenceId: regex },
    { userId: { $in: [...emails, ...profiles] } },
    { ticketId: { $in: tierIds } },
  ];
}

export async function orderMatch({ q, status, eventId, organizerId, userId, from, to }, regexFor) {
  const scopes = [];
  if (eventId) {
    scopes.push({ ticketId: { $in: await TicketModel.find({ eventId: oid(eventId) }).distinct("_id") } });
  }
  if (organizerId) {
    const profile = await AdminProfile.findById(organizerId).select("userId").lean();
    const refs = [organizerId, profile?.userId].filter(Boolean).map(oid);
    scopes.push({ ticketId: { $in: await tiersOf({ adminId: { $in: refs } }) } });
  }
  if (q) scopes.push({ $or: await searchClause(q, regexFor(q)) });

  return {
    ...(status && { status }),
    ...(userId && { userId: oid(userId) }),
    ...((from || to) && { purchasedAt: { ...(from && { $gte: from }), ...(to && { $lt: to }) } }),
    ...(scopes.length && { $and: scopes }),
  };
}
