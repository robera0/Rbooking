// One signed-in gate phone. Only the hash of its token is kept.
import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    usherId: { type: mongoose.Schema.Types.ObjectId, ref: "Usher", required: true, index: true },
    version: { type: Number, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const UsherSession = mongoose.model("UsherSession", schema);
