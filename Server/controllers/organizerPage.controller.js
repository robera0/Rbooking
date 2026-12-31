import AppError from "../errors/AppError.js";
import catchAsync from "../errors/catchAsync.js";
import { publicOrganizer } from "../service/organizerPage.service.js";

export const getPublicOrganizer = catchAsync(async (req, res, next) => {
  const organizer = await publicOrganizer(req.params.organizerId);
  if (!organizer) return next(new AppError("Organizer not found", 404));
  res.status(200).json({ success: true, organizer });
});
