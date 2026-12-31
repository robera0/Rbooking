// The organizer's own details, payment accounts and event sharing in the app.
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { UserModel } from "../models/user.model.js";
import { changeOrganizerDetails, describeOrganizer } from "../service/organizerDetails.service.js";
import { savePaymentAccounts } from "../service/savePaymentAccounts.service.js";
import { buildPost, lowestPrice } from "../service/telegramShare.service.js";
import { readOrganizerChanges, readPaymentAccounts } from "../utils/organizerInput.js";
import { eventPath } from "../utils/eventLink.js";
import { telegramConfig } from "../utils/telegramConfig.js";
import { shareableEvent } from "./telegramShare.controller.js";

// Signed in with their own password, so they may change their details here.
// Approval is only for organizers made in Telegram.
const answerOrganizer = async (req, res) => {
  const organizer = await describeOrganizer(req.user.id, { editable: true, needsApproval: false });
  res.json({ success: true, organizer });
};

// GET /api/app/organizer
export const appGetOrganizer = catchAsync(answerOrganizer);

// PATCH /api/app/organizer
export const appUpdateOrganizer = catchAsync(async (req, res) => {
  const changes = readOrganizerChanges(req.body);
  await changeOrganizerDetails(req, req.user.id, changes, "Organizer details changed in the app");
  await answerOrganizer(req, res);
});

// PUT /api/app/organizer/payment
export const appUpdatePayment = catchAsync(async (req, res) => {
  const problem = await savePaymentAccounts(req, req.user.id, readPaymentAccounts(req.body));
  if (problem) throw new AppError(problem, 400);
  await answerOrganizer(req, res);
});

// POST /api/app/organizer/events/:eventId/share. The phone's share sheet does the rest.
export const appShareEvent = catchAsync(async (req, res) => {
  const event = await shareableEvent(req.user.id, req.params.eventId);
  const [user, profile, price] = await Promise.all([
    UserModel.findById(req.user.id).select("language").lean(),
    AdminProfile.findOne({ userId: req.user.id }).select("organizationName").lean(),
    lowestPrice(event._id),
  ]);
  const { text } = buildPost(event, { price, language: user?.language });
  const link = `${telegramConfig().siteUrl}${eventPath(event, profile?.organizationName)}`;
  res.json({ success: true, preparedId: "", link, text });
});
