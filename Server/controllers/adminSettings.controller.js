import {
  hasPaidEventsOnSale,
  hasPayableAccount,
} from "../service/paymentAccounts.service.js";
import catchAsync from "../errors/catchAsync.js";
import { AdminSettingsModel } from "../models/adminSettings.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { clearSingleEventCache } from "../config/redis.js";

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
  
  if (req.body.paymentMethods) {
    // Telebirr and CBE are the providers wired up for payment verification.
    if (
      req.body.paymentMethods.some(
        (pm) => !["Telebirr", "CBE"].includes(pm.provider),
      )
    ) {
      return res.status(400).json({
        message: "Only Telebirr and CBE are supported as payment providers",
      });
    }
    if (
      req.body.paymentMethods.some(
        (pm) =>
          pm.provider === "CBE" &&
          !/^\d{13}$/.test(String(pm.accountNumber ?? "").replace(/\s/g, "")),
      )
    ) {
      return res
        .status(400)
        .json({ message: "A CBE account number has 13 digits" });
    }

    // Telebirr's receipt API only ever returns the payer's first name, so
    // a receiver name saved with a surname attached can never match on
    // verification. The frontend already trims this, but normalize here
    // too in case a request bypasses it.
    const normalizedPaymentMethods = req.body.paymentMethods.map((pm) => ({
      ...pm,
      // CBE shows the full name, so only Telebirr is cut to the first one.
      receiverName:
        pm.provider === "CBE"
          ? pm.receiverName?.trim() || ""
          : pm.receiverName?.trim().split(/\s+/)[0] || "",
      ...(pm.provider === "CBE" && {
        accountNumber: String(pm.accountNumber).replace(/\s/g, ""),
      }),
    }));

    if (!hasPayableAccount(normalizedPaymentMethods)) {
      const current = await AdminProfile.findOne({ userId: adminId })
        .select("_id")
        .lean();
      if (await hasPaidEventsOnSale(adminId, current?._id)) {
        return res.status(400).json({
          message:
            "Keep at least one payment account on while you have paid tickets on sale",
        });
      }
    }

    const profile = await AdminProfile.findOneAndUpdate(
      { userId: adminId },
      { $set: { paymentMethods: normalizedPaymentMethods } },
      { new: true, runValidators: true }
    );
    delete req.body.paymentMethods;

    if (profile) {
      // Clear cache for all events owned by this admin so changes reflect immediately
      const events = await Event.find({
        $or: [{ adminId: profile._id }, { adminId: adminId }]
      }).select("_id").lean();
      
      for (const ev of events) {
        await clearSingleEventCache(ev._id.toString());
      }
    }
  }

  const updatedSettings = await AdminSettingsModel.findOneAndUpdate(
    { adminId },
    { $set: req.body },
    { new: true, runValidators: true, upsert: true }
  );

  res.status(200).json({ success: true, settings: updatedSettings, message: "Settings updated successfully" });
});
