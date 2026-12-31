// One document per visit (30 minutes of quiet ends a visit). Written only by
// service/insightWrites.service.js, which builds atomic updates.
import mongoose from "mongoose";

export const VISIT_KEEP_DAYS = 180;

const schema = new mongoose.Schema(
  {
    visitId: { type: String, required: true },
    visitorId: String,
    surface: String,
    userId: mongoose.Schema.Types.ObjectId,
    role: String,
    startedAt: Date,
    lastAt: Date,
    day: String,
    hour: Number,
    isNew: Boolean,
    entry: String,
    entryAt: Date,
    exit: String,
    exitAt: Date,
    pages: Number,
    // the different pages opened, at most 40
    seen: [String],
    activeMs: Number,
    // type, os, browser, screen, language, connection
    device: mongoose.Schema.Types.Mixed,
    // channel, referrer, utmSource, utmMedium, utmCampaign, ref
    source: mongoose.Schema.Types.Mixed,
    // name -> first time it happened
    steps: mongoose.Schema.Types.Mixed,
    events: [String],
    orders: [mongoose.Schema.Types.ObjectId],
    // rage, dead, errors, retries
    trouble: mongoose.Schema.Types.Mixed,
    timeline: [mongoose.Schema.Types.Mixed],
    recordingUrl: String,
  },
  // "isNew" means a first-time visitor; visits are only read lean.
  { versionKey: false, minimize: false, suppressReservedKeysWarning: true },
);

schema.index({ visitId: 1 }, { unique: true });
schema.index({ startedAt: 1 }, { expireAfterSeconds: VISIT_KEEP_DAYS * 24 * 60 * 60 });
schema.index({ userId: 1, startedAt: -1 });
schema.index({ orders: 1 });
// "Forget me" deletes by this.
schema.index({ visitorId: 1 });

export const InsightVisit = mongoose.model("InsightVisit", schema);
