import mongoose from "mongoose";

// One Telegram person, with a slot for the account they buy with and, once
// connected, one for the organizer account.
const schema = new mongoose.Schema(
  {
    telegramId: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    // The organizer account in use. It may be one signed in to from paysso.et.
    organizerUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    // The one made in Telegram, kept while another is in use.
    ownOrganizerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    name: { type: String, default: "" },
    language: { type: String, enum: ["en", "am"], default: "en" },
    phone: { type: String, default: "" },
    // False once Telegram says the bot may not write to this person.
    canMessage: { type: Boolean, default: true },
    notifySales: { type: Boolean, default: true },
    // A temporary user still being emptied after its owner connected an account.
    retiring: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

// One Telegram person per buyer account, even when two connect at once.
schema.index({ userId: 1 }, { unique: true, partialFilterExpression: { userId: { $type: "objectId" } } });

export const TelegramAccount = mongoose.model("TelegramAccount", schema);
