// What still depends on an account: coming tickets and coming events.
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { ReservationModel } from "../models/reservation.model.js";
import { getAdminIdentities } from "../utils/adminOwnership.js";
import { eventHasEnded } from "../utils/eventEnded.js";
import { eventIsCancelled } from "../utils/eventAccess.js";
import { tonight } from "../utils/clubNight.js";

const isComing = (event) => !eventIsCancelled(event) && !eventHasEnded(event);

const comingEvents = async (filter) =>
  (await Event.find({ ...filter, deletedAt: null }).select("status dates").lean()).filter(isComing);

/** A paid ticket or a confirmed club table still ahead. */
export async function hasComingTickets(userId) {
  // Door sales are recorded under the seller; they are not their tickets.
  const tierIds = await UserTicketModel.find({ userId, status: "paid", channel: { $ne: "door" } }).distinct("ticketId");
  const eventIds = await TicketModel.find({ _id: { $in: tierIds } }).distinct("eventId");
  if ((await comingEvents({ _id: { $in: eventIds } })).length) return true;
  return Boolean(await ReservationModel.exists({ user: userId, status: "confirmed", night: { $gte: tonight() } }));
}

export async function comingEventsOf(userId) {
  return comingEvents({ adminId: { $in: await getAdminIdentities(userId) } });
}

/** Whether other people hold, or are paying for, tickets to these events. */
export async function ticketsHeldOn(events) {
  const tierIds = await TicketModel.find({ eventId: { $in: events.map((e) => e._id) } }).distinct("_id");
  const [sold, held] = await Promise.all([
    UserTicketModel.exists({ ticketId: { $in: tierIds }, status: "paid" }),
    UserTicketModel.exists({ ticketId: { $in: tierIds }, status: "pending", expiresAt: { $gt: new Date() } }),
  ]);
  return { sold: Boolean(sold), held: Boolean(held) };
}
