import mongoose from "mongoose";

// Messages waiting to be sent to Telegram, worked by the once-a-minute job.
const schema = new mongoose.Schema({
  telegramId: { type: String, required: true },
  kind: { type: String, required: true, enum: ["confirmed", "cancelled", "postponed", "reminder", "sold", "approved", "refused"] },
  // The same news is only ever queued once.
  dedupeKey: { type: String, required: true, unique: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  sendAfter: { type: Date, default: Date.now },
  status: { type: String, enum: ["queued", "sending", "sent", "failed", "stopped"], default: "queued" },
  attempts: { type: Number, default: 0 },
  claimedAt: { type: Date },
  createdAt: { type: Date, default: Date.now, expires: 30 * 24 * 60 * 60 },
});

schema.index({ status: 1, sendAfter: 1 });

export const TelegramMessage = mongoose.model("TelegramMessage", schema);
