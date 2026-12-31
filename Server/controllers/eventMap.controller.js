import mongoose from "mongoose";
import { Event } from "../models/events.model.js";
import catchAsync from "../errors/catchAsync.js";
import { mapLinkIn } from "../utils/mapLink.js";
import { mapPlaces } from "../service/mapPlace.service.js";

/** Where an event's own map link leads. The link is read from the event, never from the visitor. */
export const getEventMap = catchAsync(async (req, res) => {
  const { eventId } = req.params;
  const event =
    mongoose.isObjectIdOrHexString(eventId) && (await Event.findById(eventId).select("links.venues deletedAt").lean());
  if (!event || event.deletedAt) {
    return res.status(404).json({ success: false, message: "Event not found" });
  }
  const { name, address } = event.links?.venues ?? {};
  const link = mapLinkIn(name) ?? mapLinkIn(address);
  return res.json({ success: true, place: link ? await mapPlaces.find(link) : null });
});
