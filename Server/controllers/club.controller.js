import { cleanHold, cleanHours, cleanMethods } from "../utils/clubInput.js";
import { emailProblem, passwordProblem } from "../utils/credentials.js";
import {
  accessCookieOptions,
  refreshCookieOptions,
} from "../utils/sessionCookies.js";
import fs from "fs";
import mongoose from "mongoose";
import { hashPasswords } from "../service/password.js";
import { generateAccessToken, generateRefreshToken } from "../service/token.js";
import { UserModel } from "../models/user.model.js";
import { ClubModel } from "../models/club.model.js";
import { imageUploader } from "../liberary/index.js";

const parseJsonField = (value, fallback = []) => {
  if (!value) return fallback;
  try {
    return typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    return fallback;
  }
};

export const signupClub = async (req, res) => {
  try {
    let {
      firstName,
      lastName,
      email,
      password,
      clubName,
      description,
      contactPhone,
      country,
      region,
      city,
      streetAddress,
      acceptsReservations,
      holdMinutes,
      openingHours,
      paymentMethods,
    } = req.body;

    const normalizedRole = "club_owner";
    const parsedOpeningHours = parseJsonField(openingHours, []);
    const parsedPaymentMethods = parseJsonField(paymentMethods, []).map((pm) => ({
      ...pm,
      receiverName: pm.receiverName?.trim().split(/\s+/)[0] || "",
    }));

    firstName = typeof firstName === "string" ? firstName.trim() : "";
    lastName = typeof lastName === "string" ? lastName.trim() : "";
    email = typeof email === "string" ? email.trim().toLowerCase() : "";
    password = typeof password === "string" ? password.trim() : "";
    clubName = typeof clubName === "string" ? clubName.trim() : "";
    description = typeof description === "string" ? description.trim() : "";
    contactPhone = typeof contactPhone === "string" ? contactPhone.trim() : "";
    country = typeof country === "string" ? country.trim() : "";
    region = typeof region === "string" ? region.trim() : "";
    city = typeof city === "string" ? city.trim() : "";
    streetAddress = typeof streetAddress === "string" ? streetAddress.trim() : "";

    if (!firstName || !lastName || !email || !password || !clubName || !city || !region || !streetAddress || !contactPhone) {
      return res.status(400).json({ message: "Required club registration fields are missing" });
    }

    const problem = emailProblem(email) || passwordProblem(password);
    if (problem) return res.status(400).json({ message: problem });

    const existingUser = await UserModel.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: "Email already exists" });
    }

    let accounts, hours, hold;
    try {
      accounts = cleanMethods(parsedPaymentMethods);
      hours = cleanHours(parsedOpeningHours);
      hold = cleanHold(holdMinutes || 15);
    } catch (invalid) {
      return res.status(400).json({ message: invalid.message });
    }

    const parsedAcceptsReservations = acceptsReservations === true || acceptsReservations === "true";
    if (parsedAcceptsReservations && parsedPaymentMethods.length === 0) {
      return res.status(400).json({ message: "Add at least one payment method to accept reservations" });
    }

    let coverPage = "";
    if (req.file) {
      try {
        const [uploadedUrl] = await imageUploader.uploadMultipleImage([req.file.path], "clubs");
        coverPage = uploadedUrl;
        fs.unlink(req.file.path, (unlinkErr) => {
          if (unlinkErr) {
            console.error("Failed to delete temp club cover:", req.file.path, unlinkErr);
          }
        });
      } catch (uploadError) {
        console.error("Club cover upload failed:", uploadError);
        return res.status(500).json({ message: "Failed to upload club cover image" });
      }
    }

    const hashedPassword = await hashPasswords(password);
    const newUser = await UserModel.create({
      email,
      password: hashedPassword,
      role: normalizedRole,
      isProfileComplete: true,
    });

    let clubDoc;
    try {
      clubDoc = await ClubModel.create({
        owner: new mongoose.Types.ObjectId(newUser._id),
        name: clubName,
        description,
        coverPage,
        address: {
          country,
          region,
          city,
          streetAddress,
        },
        openingHours: hours,
        paymentMethods: accounts,
        acceptsReservations: parsedAcceptsReservations,
        holdMinutes: hold,
        isActive: true,
      });
    } catch (clubError) {
      // Do not leave a user behind whose email would then read as taken.
      await UserModel.deleteOne({ _id: newUser._id }).catch(() => {});
      throw clubError;
    }

    const accessToken = generateAccessToken({ id: newUser._id, role: normalizedRole });
    const refreshToken = generateRefreshToken({ id: newUser._id, role: normalizedRole });
    newUser.refreshTokens = [{ token: refreshToken }];
    await newUser.save();

    res
      .cookie("accessToken", accessToken, accessCookieOptions())
      .cookie("refreshToken", refreshToken, refreshCookieOptions())
      .status(201)
      .json({
        success: true,
        message: "Club registered successfully",
        user: {
          id: newUser._id,
          email,
          role: normalizedRole,
        },
        club: clubDoc,
      });
  } catch (error) {
    console.error("Club signup failed:", error);
    return res.status(500).json({
      message: "The club could not be registered",
    });
  }
};
