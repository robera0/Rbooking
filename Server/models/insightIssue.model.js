// One problem people ran into, however many times it happened.
import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    fingerprint: { type: String, required: true },
    kind: String,
    text: String,
    page: String,
    where: String,
    status: Number,
    count: Number,
    visitors: [String],
    visitorCount: Number,
    first: Date,
    last: Date,
    lastRequestId: String,
    devices: [String],
    state: { type: String, enum: ["open", "fixed"], default: "open" },
    fixedAt: Date,
    stack: String,
  },
  // "where" is also a mongoose method name; only the stored field is meant.
  { versionKey: false, suppressReservedKeysWarning: true },
);

schema.index({ fingerprint: 1 }, { unique: true });
schema.index({ state: 1, visitorCount: -1 });
schema.index({ last: -1 });

export const InsightIssue = mongoose.model("InsightIssue", schema);
