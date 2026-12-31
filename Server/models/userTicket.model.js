import mongoose from "mongoose";

const UserTicketSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    ticketId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
    },
    ticketType: {
      type: String,
    },
    orderNo: {
      type: String,
      required: true,
      unique: true,
    },

    receiptNo: {
      source: String,
    },
    referenceId: { type: String },

    isVerified: {
      type: Boolean,
      required: true,
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },

    totalAmount: {
      type: Number,
      required: true,
    },

    status: {
      type: String,
      enum: ["pending", "paid", "expired", "cancelled", "refunded"],
      default: "pending",
    },

    qrCode: {
      type: String,
      default: "",
    },

    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },

    phone: {
      type: String,
      default: "",
    },

    receiptUrl: {
      type: String,
      default: "",
    },

    // Which of the organizer's Telebirr numbers received the payment, worked
    // out when the receipt was verified. accountNumber is null when two of
    // their numbers share the same holder name. Absent on orders paid before
    // this was recorded, and on free orders.
    paidTo: {
      provider: String,
      accountNumber: String,
      receiverName: String,
    },

    purchasedAt: {
      type: Date,
      default: Date.now,
    },

    // "door" = sold in person at the gate and checked in on the spot.
    // Orders made in the app have no channel (treated as online).
    channel: { type: String, enum: ["online", "door"], default: undefined },
    // Who paid at the door, as named on the receipt.
    payerName: { type: String, default: undefined },
    soldBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: undefined },

    // Set when the buyer used a promoter's referral code. The name and code
    // are copied so reports stay right even if the code is edited later.
    referral: {
      referralId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Referral",
        default: undefined,
      },
      code: String,
      name: String,
    },

    // Refund + commission snapshots. The snapshot keeps historical revenue
    // correct when the platform commission rate changes later.
    refundedAt: { type: Date, default: null },
    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    refundAmount: { type: Number, default: 0 },
    refundReason: { type: String, default: "" },
    commissionRate: { type: Number, default: null },
    commissionAmount: { type: Number, default: null },

    // Answers to the event's form, one entry per ticket.
    attendees: {
      type: [
        {
          _id: false,
          answers: [
            {
              _id: false,
              fieldId: String,
              label: String,
              type: { type: String },
              value: mongoose.Schema.Types.Mixed,
            },
          ],
        },
      ],
      default: undefined,
    },

    // People who entered one by one with their own seat QR.
    seatCheckIns: {
      type: [
        {
          _id: false,
          seat: { type: Number, required: true },
          at: Date,
          by: { type: mongoose.Schema.Types.ObjectId },
        },
      ],
      default: undefined,
    },

    checked: {
      checkedIn: { type: Boolean, default: false },
      checkedInAt: { type: Date, default: null },
      checkedInBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "AdminProfile",
        default: null,
      },
    },
  },
  {
    timestamps: true,
  },
);

UserTicketSchema.index({ userId: 1, ticketId: 1 });
// The sweep that expires unpaid orders runs every minute on these two.
UserTicketSchema.index({ status: 1, expiresAt: 1 });
// Sales figures group paid and refunded orders by ticket type.
UserTicketSchema.index({ status: 1, purchasedAt: -1 });
// The order list, newest first.
UserTicketSchema.index({ purchasedAt: -1, createdAt: -1 });
UserTicketSchema.index({ ticketId: 1, status: 1 });
UserTicketSchema.index({ "referral.referralId": 1, status: 1 });
// One Telebirr receipt can pay for one order. Partial so tickets without a
// referenceId (unverified, or verified before this field existed) don't
// collide with each other.
UserTicketSchema.index(
  { referenceId: 1 },
  { unique: true, partialFilterExpression: { referenceId: { $type: "string" } } },
);

export const UserTicketModel = mongoose.model("UserTicket", UserTicketSchema);
