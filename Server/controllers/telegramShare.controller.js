import mongoose from "mongoose";
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import { Event } from "../models/events.model.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { buildPost, lowestPrice, preparePost } from "../service/telegramShare.service.js";
import { adminOwnsEvent } from "../utils/adminOwnership.js";
import { salesProblem } from "../utils/eventAccess.js";

/** Organizers share their own events; a buyer may share any event on sale. */
export async function shareableEvent(userId, eventId, { asBuyer = false } = {}) {
  const event = mongoose.isValidObjectId(eventId) && (await Event.findById(eventId).lean());
  if (!event || (asBuyer && event.deletedAt)) throw new AppError("Event not found", 404);
  if (!asBuyer && !(await adminOwnsEvent(userId, event))) throw new AppError("You can only share your own events", 403);
  const problem = salesProblem(event) || (event.status === "published" ? "" : "This event is not on sale yet");
  if (problem) throw new AppError(problem, 409);
  return event;
}

// POST /api/telegram/events/:eventId/share
export const shareEvent = catchAsync(async (req, res) => {
  const { telegram, id: userId } = req.user ?? {};
  if (!telegram) throw new AppError("Open this in Telegram", 403);
  const event = await shareableEvent(userId, req.params.eventId, { asBuyer: telegram.slot !== "organizer" });
  const [account, price] = await Promise.all([
    TelegramAccount.findOne({ telegramId: telegram.telegramId }).select("language").lean(),
    lowestPrice(event._id),
  ]);
  const post = buildPost(event, { price, language: account?.language });
  const preparedId = await preparePost(telegram.telegramId, post);
  res.json({ success: true, preparedId, link: post.link, text: post.text });
});
