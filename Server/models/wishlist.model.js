import mongoose from "mongoose";

const wishlistItemSchema = new mongoose.Schema({
  eventId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Event",
    required: true,
  },

  ticketId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Ticket",
    // An event can be saved before it has ticket types.
    required: false,
  },
});

const wishlistSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },

  items: [wishlistItemSchema],
});

export const wishlistModel = mongoose.model("wishlist", wishlistSchema);
