// An event as stored (drafts included) with its ticket types, for editing.
// Mounted only behind actAsOrganizer, so req.user is the organizer.
import mongoose from "mongoose";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { adminOwnsEvent } from "../utils/adminOwnership.js";
import catchAsync from "../errors/catchAsync.js";

export const editableEvent = catchAsync(async (req, res) => {
  const { eventId } = req.params;
  const event = mongoose.isValidObjectId(eventId)
    ? await Event.findById(eventId).lean()
    : null;
  if (!event || event.deletedAt || !(await adminOwnsEvent(req.user.id, event))) {
    return res.status(404).json({ success: false, message: "Event not found" });
  }
  const tickets = await TicketModel.find({ eventId })
    .select("name price totalQuantity availableQuantity isActive")
    .sort({ _id: 1 })
    .lean();
  return res.json({ success: true, event, tickets });
});
