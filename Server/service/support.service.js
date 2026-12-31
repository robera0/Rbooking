// The fixes support used to need the database for: an organizer payout, a
// user's sign-in email or phone, a password link and ending every session.
import mongoose from "mongoose";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Payout } from "../models/payout.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { UserModel } from "../models/user.model.js";
import AppError from "../errors/AppError.js";
import { recordAudit } from "./audit.service.js";
import { endAppSessions } from "./appSession.service.js";
import { requestPasswordReset } from "./passwordReset.service.js";
import { sendPasswordResetEmail } from "../utils/sendEmail.js";
import { emailProblem } from "../utils/credentials.js";
import { forgetAccount } from "../utils/accountState.js";

const METHODS = Payout.schema.path("method").enumValues;
const text = (value, max) => String(value ?? "").trim().slice(0, max);

const find = async (Model, value, label) => {
  const found = mongoose.isValidObjectId(value) ? await Model.findById(value) : null;
  if (!found) throw new AppError(`${label} not found`, 404);
  return found;
};

export async function recordPayout(req, adminId, { amount, method = "Telebirr", reference, note } = {}) {
  const organizer = await find(AdminProfile, adminId, "Organizer");
  const value = Math.round(Number(amount) * 100) / 100;
  if (!(value > 0) || value > 100_000_000) throw new AppError("Enter the amount that was sent", 400);
  if (!METHODS.includes(method)) throw new AppError("Unknown payment method", 400);
  const ref = text(reference, 100);
  // The same transfer must not be counted twice.
  if (ref && (await Payout.exists({ reference: ref, status: "paid" }))) {
    throw new AppError("A payout with this reference is already recorded", 409);
  }
  const payout = await Payout.create({
    organizerId: organizer._id,
    amount: value,
    method,
    reference: ref,
    note: text(note, 500),
    createdBy: req.user.id,
    paidAt: new Date(),
  });
  await recordAudit({
    req,
    action: "payout.record",
    entityType: "organizer",
    entityId: String(organizer._id),
    message: `Payout of ${value} Birr to ${organizer.organizationName} recorded`,
    metadata: { payoutId: String(payout._id), method, reference: ref },
  });
  return { id: String(payout._id), amount: value };
}

// Kept, not deleted, so the history shows the mistake and its correction.
export async function voidPayout(req, payoutId, { reason } = {}) {
  const why = text(reason, 500);
  if (!why) throw new AppError("Say why this payout is being removed", 400);
  const payout = mongoose.isValidObjectId(payoutId)
    ? await Payout.findOneAndUpdate({ _id: payoutId, status: "paid" }, { status: "void", note: why }, { new: true })
    : null;
  if (!payout) throw new AppError("Payout not found or already removed", 404);
  await recordAudit({
    req,
    action: "payout.void",
    entityType: "organizer",
    entityId: String(payout.organizerId),
    message: `Payout of ${payout.amount} Birr removed`,
    metadata: { payoutId: String(payout._id), reason: why },
  });
  return { id: String(payout._id), status: "void" };
}

export async function updateContact(req, userId, { email, phone } = {}) {
  const user = await find(UserModel, userId, "User");
  const changed = [];
  if (email !== undefined && String(email).trim().toLowerCase() !== String(user.email).toLowerCase()) {
    const problem = emailProblem(email);
    if (problem) throw new AppError(problem, 400);
    const next = String(email).trim();
    if (await UserModel.exists({ email: next, _id: { $ne: user._id } })) {
      throw new AppError("Another account already uses this email", 409);
    }
    // Links sent to the old address must stop working.
    await UserModel.updateOne({ _id: user._id }, { $set: { email: next }, $unset: { resetToken: "", resetTokenExpires: "" } });
    changed.push(`email from ${user.email} to ${next}`);
  }
  if (phone !== undefined) {
    const next = text(phone, 30);
    if (next && !/^\+?[\d\s-]{7,20}$/.test(next)) throw new AppError("Enter a valid phone number", 400);
    await ProfileModel.updateOne({ userId: user._id }, { $set: { phone: next } });
    changed.push("phone");
  }
  if (!changed.length) throw new AppError("Nothing to update", 400);
  await recordAudit({
    req,
    action: "user.contact",
    entityType: "user",
    entityId: String(user._id),
    message: `Changed ${changed.join(" and ")}`,
  });
  return { id: String(user._id) };
}

export async function sendPasswordLink(req, userId, { send = sendPasswordResetEmail } = {}) {
  const user = await find(UserModel, userId, "User");
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const result = await requestPasswordReset(user.email, { send, clientUrl });
  if (!result.sent) {
    throw new AppError(
      result.error ? "The email could not be sent. Check the mail settings." : "No link was sent: the account is not active, or one was sent less than a minute ago.",
      result.error ? 502 : 409,
    );
  }
  await recordAudit({ req, action: "user.passwordLink", entityType: "user", entityId: String(user._id), message: `Password link sent to ${user.email}` });
  return { sent: true };
}

export async function signOutEverywhere(req, userId) {
  const user = await find(UserModel, userId, "User");
  await UserModel.updateOne({ _id: user._id }, { $set: { refreshTokens: [] } });
  await endAppSessions(user._id);
  forgetAccount(user._id);
  await recordAudit({ req, action: "user.signout", entityType: "user", entityId: String(user._id), message: `Signed ${user.email} out everywhere` });
  return { signedOut: true };
}
