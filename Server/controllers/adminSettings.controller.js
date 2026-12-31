import { savePaymentAccounts } from "../service/savePaymentAccounts.service.js";
import catchAsync from "../errors/catchAsync.js";
import { AdminSettingsModel } from "../models/adminSettings.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";

export const getAdminSettings = catchAsync(async (req, res) => {
  const adminId = req.user.id; // user ID from JWT (which is the admin's base User ID)
  
  let settings = await AdminSettingsModel.findOne({ adminId });
  
  if (!settings) {
    // If settings don't exist, create defaults based on admin profile
    const adminProfile = await AdminProfile.findOne({ userId: adminId });
    
    // By default, activate all payment methods they provided during registration
    let defaultActivePayments = [];
    if (adminProfile && adminProfile.paymentMethods) {
      defaultActivePayments = adminProfile.paymentMethods.map(pm => pm.provider);
    }

    settings = await AdminSettingsModel.create({
      adminId,
      activePaymentMethods: defaultActivePayments,
    });
  }

  // Fetch available methods every time so the frontend knows what to display
  const adminProfileForAvailable = await AdminProfile.findOne({ userId: adminId });
  const paymentMethods = adminProfileForAvailable?.paymentMethods || [];

  res.status(200).json({ success: true, settings, paymentMethods });
});

export const updateAdminSettings = catchAsync(async (req, res) => {
  const adminId = req.user.id;
  
  // Only these belong to the settings document; anything else, such as another
  // account's adminId, is ignored. The body itself is left as it arrived.
  const changes = Object.fromEntries(
    ["notifications", "eventClassifications", "activePaymentMethods"]
      .filter((key) => req.body[key] !== undefined)
      .map((key) => [key, req.body[key]]),
  );

  if (req.body.paymentMethods) {
    const problem = await savePaymentAccounts(req, adminId, req.body.paymentMethods);
    if (problem) return res.status(400).json({ message: problem });
  }

  const updatedSettings = await AdminSettingsModel.findOneAndUpdate(
    { adminId },
    { $set: changes },
    { new: true, runValidators: true, upsert: true }
  );

  res.status(200).json({ success: true, settings: updatedSettings, message: "Settings updated successfully" });
});
