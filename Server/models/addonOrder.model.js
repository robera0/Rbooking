import mongoose from "mongoose";

export const ADDON_TYPES = ["wristband", "gate_staff"];
export const ADDON_STATUSES = [
  "pending_payment",
  "paid",
  "in_progress",
  "delivered",
  "cancelled",
];

const itemSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ADDON_TYPES, required: true },
    // Copied from the package when ordered, so later edits and deletions do
    // not change past orders. Absent on orders made before packages.
    packageId: { type: String },
    packageName: { type: String },
    pricingMode: { type: String, enum: ["per_unit", "bundle"] },
    // Wristbands or people delivered (a pack counts all it contains).
    units: { type: Number, min: 1 },
    // Units, or packs for pack pricing.
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ADDON_STATUSES, required: true },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    note: { type: String, default: "" },
  },
  { _id: false },
);

const addonOrderSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      index: true,
    },
    // Same convention as Event.adminId (the AdminProfile _id).
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdminProfile",
      required: true,
      index: true,
    },
    items: { type: [itemSchema], default: [] },
    totalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ADDON_STATUSES,
      default: "pending_payment",
      index: true,
    },
    // Snapshot of where the organizer was told to pay.
    payTo: {
      telebirrPhone: { type: String, default: "" },
      receiverName: { type: String, default: "" },
    },
    receiptUrl: { type: String, default: "" },
    referenceId: { type: String },
    paidAt: { type: Date, default: null },
    statusHistory: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

// One Telebirr receipt can pay for one add-on order.
addonOrderSchema.index(
  { referenceId: 1 },
  { unique: true, partialFilterExpression: { referenceId: { $type: "string" } } },
);

export const AddonOrder = mongoose.model("AddonOrder", addonOrderSchema);
