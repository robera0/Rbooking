import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: function () {
        // Password required only if not Google user
        return !this.googleId;
      },
    },
    googleId: { type: String },
    refreshTokens: [
      {
        token: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    role: {
      type: String,
      default: "user",
      trim: true,
      enum: ["admin", "user", "club_owner", "super_admin"],
    },
    status: {
      type: String,
      default: "active",
      enum: ["active", "suspended", "banned"],
    },
    isProfileComplete: {
      type: Boolean,
      default: false,
    },
    resetToken: String,
    resetTokenExpires: Date,
    lastLoginAt: { type: Date, default: null },
    // Chosen in the phone app. Telegram keeps its own on its account.
    language: { type: String, enum: ["en", "am"] },
    // Soft delete: orders and transactions still point at this account.
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

userSchema.set("toJSON", {
  transform: function (doc, ret) {
    delete ret.password;
    delete ret.refreshTokens;
    delete ret.resetToken;
    delete ret.resetTokenExpires;
    return ret;
  },
});

export const UserModel = mongoose.model("User", userSchema);
