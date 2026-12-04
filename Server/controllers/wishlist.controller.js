import mongoose from "mongoose";
import redisClient, { clearWishListCache, safeRedis, REDIS_PREFIX } from "../config/redis.js";
import whishListService from "../service/wishlist.service.js";
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";

/*  GET WISHLIST  */

export const getWishlist = catchAsync(async (req, res) => {
  const userId = new mongoose.Types.ObjectId(req.user.id);
  const cacheKey = `${REDIS_PREFIX}user:wishlist:${userId}`;
  const cachedWishlist = await safeRedis(() => redisClient.smembers(cacheKey), []);
  if (cachedWishlist && cachedWishlist.length > 0) {
    const populatedItems = await whishListService.findOne(userId);
    // Refresh the cache rolling TTL (1 hour) to keep active users warm
    await safeRedis(() => redisClient.expire(cacheKey, 3600));
    return res.status(200).json({
      success: true,
      wishlist: populatedItems,
      source: "cache-hit",
    });
  }

  const wishlist = await whishListService.findOne(userId);

  // Nothing saved yet is a normal, empty list, not an error.
  if (!wishlist) {
    return res
      .status(200)
      .json({ success: true, wishlist: { userId, items: [] } });
  }
  const itemIdsToCache = (wishlist?.items || [])
    .map((item) => item?.eventId?._id?.toString())
    .filter(Boolean);
  // write pipeline
  if (itemIdsToCache.length > 0) {
    await safeRedis(() => {
      const pipeline = redisClient.pipeline();
      pipeline.sadd(cacheKey, ...itemIdsToCache);
      pipeline.expire(cacheKey, 3600);
      return pipeline.exec();
    });
  } else {
    await safeRedis(() => redisClient.unlink(cacheKey));
  }

  return res.status(200).json({
    success: true,
    wishlist,
    source: "database",
  });
});

/*  ADD TO WISHLIST  */

// One entry per event, whichever ticket type the screen had selected.
export const addWishlist = catchAsync(async (req, res, next) => {
  const { eventId, ticketId } = req.body;
  if (!mongoose.isValidObjectId(eventId) || !eventId) {
    return next(new AppError("Event not found", 400));
  }
  const userId = new mongoose.Types.ObjectId(req.user.id);
  const item = {
    eventId: new mongoose.Types.ObjectId(eventId),
    ...(mongoose.isValidObjectId(ticketId) && ticketId
      ? { ticketId: new mongoose.Types.ObjectId(ticketId) }
      : {}),
  };

  await whishListService.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId } },
    { upsert: true },
  );
  await whishListService.findOneAndUpdate(
    { userId, "items.eventId": { $ne: item.eventId } },
    { $push: { items: item } },
  );

  await clearWishListCache(userId);
  const wishlist = await whishListService.findOne(userId);
  res.status(200).json({ message: "Added to wishlist", wishlist });
});

/*  REMOVE FROM WISHLIST  */

// Removes the event itself. (Removing by ticket type did nothing when the
// event had been saved from a screen showing a different one.)
export const removeWishlist = catchAsync(async (req, res, next) => {
  const { eventId, ticketId } = req.body;
  const match = mongoose.isValidObjectId(eventId) && eventId
    ? { eventId: new mongoose.Types.ObjectId(eventId) }
    : mongoose.isValidObjectId(ticketId) && ticketId
      ? { ticketId: new mongoose.Types.ObjectId(ticketId) }
      : null;
  if (!match) return next(new AppError("Event not found", 400));

  const userId = new mongoose.Types.ObjectId(req.user.id);
  await whishListService.findOneAndUpdate({ userId }, { $pull: { items: match } });

  await clearWishListCache(userId);
  const wishlist = await whishListService.findOne(userId);
  res.status(200).json({ message: "Removed from wishlist", wishlist });
});
