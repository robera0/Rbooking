import { ProfileModel } from "../models/profile.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import multer from "multer";
import fs from "fs";
import mongoose from "mongoose";
import catchAsync from "../errors/catchAsync.js";
import { safeParse } from "../utils/safeParse.js";
import AdminProfileService from "../service/adminProfile.service.js";
import ProfileService from "../service/profile.service.js";
import { imageUploader } from "../liberary/index.js";

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/");
  },
  filename: (req, file, cb) => {
    const ext = file.originalname.split(".").pop();
    cb(null, Date.now() + "." + ext);
  },
});

export const upload = multer({ storage });

export const getProfile = catchAsync(async (req, res, next) => {
  const userId = new mongoose.Types.ObjectId(req.user.id);
  let profile;
  if (req.user.role === "admin") {
    profile = await AdminProfileService.findOne(userId);
  } else {
    profile = await ProfileService.findOne(userId);
  }
  res.status(200).json({ user: profile });
});

// EDIT USER PROFILE
export const updateUser = catchAsync(async (req, res, next) => {
  const user_id = new mongoose.Types.ObjectId(req.user.id);

  if (!user_id) {
    return res.status(401).json({ message: "There is no user" });
  }

  try {
    const {
      username,
      fullName,
      nationality,
      phone,
      dateOfBirth,
      Gender,
      address,
      bio,
      firstName,
      lastName,
      organizationName,
      role,
      website,
      country,
      city,
      region,
      streetAddress,
      paymentMethods,
    } = req.body;

    // Build avatarUrl/coverPage from the uploaded file (handled by multer, then Cloudinary)
    let avatarUrl;
    let coverPage;

    if (req.files?.avatarUrl?.[0]) {
      const avatarFile = req.files.avatarUrl[0];
      [avatarUrl] = await imageUploader.uploadMultipleImage(
        [avatarFile.path],
        "avatars",
      );
      fs.unlink(avatarFile.path, (unlinkErr) => {
        if (unlinkErr)
          console.error("Failed to delete temp file:", avatarFile.path, unlinkErr);
      });
    }
    if (req.files?.coverPage?.[0]) {
      const coverFile = req.files.coverPage[0];
      [coverPage] = await imageUploader.uploadMultipleImage(
        [coverFile.path],
        "covers",
      );
      fs.unlink(coverFile.path, (unlinkErr) => {
        if (unlinkErr)
          console.error("Failed to delete temp file:", coverFile.path, unlinkErr);
      });
    }

    const normalizedPhone = phone
      ? phone.startsWith("+251")
        ? phone
        : phone.startsWith("0")
          ? `+251${phone.slice(1)}`
          : `+251${phone}`
      : undefined;

    if (normalizedPhone) {
      const existingUser = await ProfileService.findByPhone(normalizedPhone);
      if (
        existingUser &&
        existingUser.userId.toString() !== user_id.toString()
      ) {
        return res.status(400).json({ message: "phone already exists" });
      }
    }

    const updates = Object.fromEntries(
      Object.entries({
        username,
        fullName,
        nationality,
        phone: normalizedPhone,
        dateOfBirth,
        Gender,
        address,
        bio,
        avatarUrl,
        coverPage,
        firstName,
        lastName,
        organizationName,
        role,
        website,
        country,
        city,
        region,
        streetAddress,
        paymentMethods: paymentMethods ? safeParse(paymentMethods) : undefined,
      }).filter(([_, v]) => v !== undefined && v !== ""),
    );

    let updatedProfile;
    if (req.user.role === "admin") {
      updatedProfile = await AdminProfile.findOneAndUpdate(
        { userId: user_id },
        updates,
        {
          new: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          upsert: true,
        },
      );
    } else {
      updatedProfile = await ProfileModel.findOneAndUpdate(
        { userId: user_id },
        updates,
        {
          new: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          upsert: true,
        },
      );
    }

    return res.status(200).json({
      success: true,
      profile: updatedProfile,
      message: "Profile updated successfully",
    });
  } catch (error) {
    if (error.code === 11000) {
      const taken = Object.keys(error.keyPattern ?? {})[0] === "username" ? "This username is already taken. Try another one." : "These details already belong to another account.";
      return res.status(409).json({ message: taken });
    }
    console.error("Profile update failed:", error);
    res.status(500).json({ message: "We could not save your profile. Please try again." });
  }
});
