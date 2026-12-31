import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const tableSchema = new mongoose.Schema(
  {
    club: { type: ObjectId, ref: "Club", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 }, // "VIP 3"
    section: { type: String, trim: true, maxlength: 60, default: "Main floor" },
    kind: { type: String, enum: ["table", "couch", "booth"], default: "table" },
    capacity: { type: Number, required: true, min: 1, max: 100 },
    price: { type: Number, required: true, min: 0 }, // paid to reserve
    minSpend: { type: Number, min: 0 }, // shown, settled at the club
    picture: String,
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const ClubTableModel = mongoose.model("ClubTable", tableSchema);

export const HOLDING = ["pending", "confirmed", "checked_in"];

const reservationSchema = new mongoose.Schema(
  {
    reservationNo: { type: String, required: true, unique: true },
    club: { type: ObjectId, ref: "Club", required: true, index: true },
    table: { type: ObjectId, ref: "ClubTable", required: true },
    tableName: String,
    user: { type: ObjectId, ref: "User", required: true, index: true },
    guestName: String,
    phone: String,
    night: { type: String, required: true }, // "2026-10-10", the club's night, not the calendar day
    partySize: { type: Number, required: true },
    arrivalBy: String, // "23:30"
    amount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "cancelled", "expired", "checked_in"],
      default: "pending",
    },
    holdExpiresAt: Date, // pending holds expire
    qrCode: String, // for check-in at the door
    referenceId: String,
    receiptUrl: String,
    paidTo: { provider: String, accountNumber: String, receiverName: String },
    paidAt: Date,
    checkedInAt: Date,
  },
  { timestamps: true },
);

// Prevents double booking: one active reservation per table per night
reservationSchema.index(
  { table: 1, night: 1 },
  { unique: true, partialFilterExpression: { status: { $in: HOLDING } } },
);
// One reservation per guest per club per night.
reservationSchema.index(
  { user: 1, club: 1, night: 1 },
  { unique: true, partialFilterExpression: { status: { $in: HOLDING } } },
);
// And one receipt pays once.
reservationSchema.index(
  { referenceId: 1 },
  { unique: true, partialFilterExpression: { referenceId: { $type: "string" } } },
);

export const ReservationModel = mongoose.model("reservation", reservationSchema);
