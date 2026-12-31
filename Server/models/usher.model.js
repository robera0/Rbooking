// A gate staff account. Made by a super admin, kept apart from the users of the
// website: it can only scan and sell at the door, for the events listed here.
import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    password: { type: String, required: true, select: false },
    eventIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Event" }],
    active: { type: Boolean, default: true },
    // Goes up with a new password or a turn-off; older sessions stop counting.
    sessionVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

export const Usher = mongoose.model("Usher", schema);
