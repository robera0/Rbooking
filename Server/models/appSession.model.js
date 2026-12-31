// One signed-in phone app. Only the hash of its token is kept.
import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    slot: { type: String, required: true, enum: ["buyer", "organizer"] },
    createdAt: { type: Date, required: true },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

schema.index({ userId: 1, slot: 1, lastUsedAt: -1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AppSession = mongoose.model("AppSession", schema);
