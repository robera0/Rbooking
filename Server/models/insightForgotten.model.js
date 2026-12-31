// Visitors who said "No thanks", so that a batch still on its way is not kept.
import mongoose from "mongoose";

export const FORGOTTEN_KEEP_DAYS = 7;

const schema = new mongoose.Schema(
  { _id: String, at: { type: Date, required: true } },
  { versionKey: false, collection: "insightForgotten" },
);

schema.index({ at: 1 }, { expireAfterSeconds: FORGOTTEN_KEEP_DAYS * 24 * 60 * 60 });

export const InsightForgotten = mongoose.model("InsightForgotten", schema);
