// Daily counters, kept for good. _id = day|surface|device|kind|page|key.
import mongoose from "mongoose";

const schema = new mongoose.Schema(
  { _id: String, day: String, surface: String, device: String, kind: String, page: String, key: String, n: Number, ms: Number, n2: Number },
  { versionKey: false },
);

schema.index({ day: 1, kind: 1, page: 1 });
schema.index({ kind: 1, page: 1, day: 1 });

export const InsightCount = mongoose.model("InsightCount", schema);
