import {
  ACCESS_TOKEN_SECRET,
  generateRefreshToken,
  generateAccessToken,
  verifyExchangeToken,
} from "../service/token.js";
import { hashPasswords, comparePassword } from "../service/password.js";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import AdminProfileService from "../service/adminProfile.service.js";
import UserService from "../service/user.service.js";
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import {
  clearSessionCookies,
  revokeRefreshToken,
} from "../utils/sessionCookies.js";
import mongoose from "mongoose";
dotenv.config();

const refreshToken_SECRET = process.env.REFRESH_TOKEN_SECRET;
const isProduction = process.env.NODE_ENV === "production";

// Cookies previously had no maxAge, making them session cookies that were
// cleared on browser close regardless of the JWTs' own (longer) validity.
// Set maxAge to match the 3-day token expiry in service/token.js so a
// session actually lasts 3 days, closed browser or not.
const COOKIE_MAX_AGE = 3 * 24 * 60 * 60 * 1000;
const cookieOptions = () => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/",
  maxAge: COOKIE_MAX_AGE,
});

export const registerAdmin = async (req, res) => {
  try {
    let {
      email,
      password,
      firstName,
      lastName,
      phone,
      organizationName,
      businessType,
      country,
      city,
      region,
      streetAddress,
      adminRole,
      paymentMethods,
    } = req.body;

    let parsedPaymentMethods = [];
    if (paymentMethods) {
      try {
        parsedPaymentMethods = JSON.parse(paymentMethods);
      } catch (e) {
        parsedPaymentMethods = [];
      }
    }
    // Telebirr's receipt API only ever returns the payer's first name, so
    // a receiver name saved with a surname attached can never match on
    // verification. The frontend already trims this, but normalize here
    // too in case a request bypasses it.
    parsedPaymentMethods = parsedPaymentMethods.map((pm) => ({
      ...pm,
      receiverName: pm.receiverName?.trim().split(/\s+/)[0] || "",
    }));

    // Telebirr is the only provider wired up for payment verification.
    // The frontend's signup form only offers Telebirr, but enforce it here
    // too since this endpoint can be hit directly.
    if (
      parsedPaymentMethods.length === 0 ||
      parsedPaymentMethods.some((pm) => pm.provider !== "Telebirr")
    ) {
      return res.status(400).json({
        message: "A Telebirr payment method is required to register",
      });
    }

    let coverPage = "";
    if (req.file) {
      coverPage = `uploads/${req.file.filename}`;
    }

    // Trim all string fields
    email = typeof email === "string" ? email.trim().toLowerCase() : email;
    password = typeof password === "string" ? password.trim() : password;
    firstName = typeof firstName === "string" ? firstName.trim() : firstName;
    lastName = typeof lastName === "string" ? lastName.trim() : lastName;
    phone = typeof phone === "string" ? phone.trim() : phone;
    organizationName =
      typeof organizationName === "string"
        ? organizationName.trim()
        : organizationName;
    businessType =
      typeof businessType === "string" ? businessType.trim() : businessType;
    country = typeof country === "string" ? country.trim() : country;
    city = typeof city === "string" ? city.trim() : city;
    region = typeof region === "string" ? region.trim() : region;
    streetAddress =
      typeof streetAddress === "string" ? streetAddress.trim() : streetAddress;
    adminRole = typeof adminRole === "string" ? adminRole.trim() : adminRole;

    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({ message: "Required fields are missing" });
    }

    const existingUser = await UserService.findByEmail(email);
    if (existingUser) {
      return res.status(400).json({ message: "Email already exists" });
    }

    const hashedPassword = await hashPasswords(password);

    const session = await mongoose.startSession();
    session.startTransaction();

    let userId;
    let baseUserDocument;

    try {
      // Create the base User
      const newUsers = await UserService.create(
        [
          {
            email,
            password: hashedPassword,
            role: "admin",
          },
        ],
        { session },
      );

      baseUserDocument = newUsers[0];
      userId = baseUserDocument._id;

      // Create the Admin Profile
      await AdminProfileService.create(
        [
          {
            userId: userId,
            email: email,
            firstName,
            lastName,
            phone,
            organizationName,
            businessType,
            country,
            city,
            region,
            streetAddress,
            adminRole,
            coverPage,
            paymentMethods: parsedPaymentMethods,
          },
        ],
        { session },
      );

      await session.commitTransaction();
      session.endSession();
    } catch (transactionError) {
      await session.abortTransaction();
      session.endSession();
      throw transactionError;
    }

    const tokenPayload = { id: userId, role: "admin" };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    baseUserDocument.refreshTokens = [{ token: refreshToken }];
    await baseUserDocument.save();
    await revokeRefreshToken(req.cookies?.refreshToken);

    res
      .cookie("accessToken", accessToken, cookieOptions())
      .cookie("refreshToken", refreshToken, cookieOptions())
      .status(201)
      .json({
        success: true,
        message: "Admin created and logged in successfully",
        user: {
          id: userId,
          email: email,
          role: "admin",
        },
      });
  } catch (error) {
    console.error("register user error:", error);
    return res.status(500).json({
      message: "The admin cannot be registered",
      error: error.message,
    });
  }
};

// REGISTER USER

export const register = catchAsync(async (req, res, next) => {
  const { fullname, email, password } = req.body;

  if (!fullname || !email || !password) {
    return next(new AppError("Required fields are missing", 400));
  }

  // Only plain text is accepted: an object here would reach the database
  // query as an operator, or break the username step below.
  if ([fullname, email, password].some((value) => typeof value !== "string")) {
    return next(new AppError("Invalid sign up details", 400));
  }

  const existingUser = await UserService.findByEmail(email);
  if (existingUser) return next(new AppError("Email already exists", 400));

  const hashedPassword = await hashPasswords(password);

  const newUser = await UserService.create({
    email,
    password: hashedPassword,
    role: "user",
  });

  try {
    // Generate a unique default username from fullname or email prefix
    const baseUsername = fullname
      ? fullname.replace(/\s+/g, "").toLowerCase()
      : email.split("@")[0];
    let username = baseUsername;
    let count = 0;
    while (await ProfileModel.findOne({ username })) {
      count++;
      username = `${baseUsername}${count}`;
    }

    await ProfileModel.create({
      userId: newUser._id,
      username,
      fullName: fullname,
    });
  } catch (error) {
    // Do not leave an account with no profile: it would block this email
    // from ever signing up again.
    await UserModel.deleteOne({ _id: newUser._id });
    throw error;
  }

  res.status(201).json({
    success: true,
    message: "User registered successfully",
    user: newUser,
  });
});

//
export const login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  const user = await UserService.findByEmail(email);

  if (!user) {
    return next(new AppError("User not found", 404));
  }

  if (user.status !== "active") {
    const message =
      user.status === "banned"
        ? "Your account has been banned from using Paysso"
        : user.status === "suspended"
          ? "Your account is suspended. Contact support."
          : "Your account is not active.";
    return next(new AppError(message, 403));
  }

  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const payload = {
    id: user._id,
    email: user.email,
    role: user.role,
  };

  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);

  const MAX_TOKENS = 5;
  user.lastLoginAt = new Date();
  user.refreshTokens.push({ token: refreshToken });
  if (user.refreshTokens.length > MAX_TOKENS) {
    user.refreshTokens = user.refreshTokens.slice(-MAX_TOKENS);
  }

  await user.save();
  // Signing in replaces whoever was signed in on this browser, so their old
  // refresh token cannot bring that session back later.
  await revokeRefreshToken(req.cookies?.refreshToken);

  res
    .cookie("accessToken", accessToken, cookieOptions())
    .cookie("refreshToken", refreshToken, cookieOptions())
    .status(200)
    .json({ role: user.role, message: "Logged in successfully" });
});

// Exchanges a short-lived one-time code (issued by the Google OAuth
// callback redirect) for a real session. Called by the frontend right
// after landing back on its own domain, so the cookies set here are
// first-party - unlike setting them directly from the callback response,
// which would bind them to the backend's own cross-site domain. Signed
// rather than stored server-side (e.g. in Redis) so this keeps working
// even when Redis isn't available/provisioned on the current host.
export const googleExchange = catchAsync(async (req, res, next) => {
  const { code } = req.body;

  if (!code) {
    return res.status(400).json({ message: "Missing exchange code" });
  }

  let decoded;
  try {
    decoded = verifyExchangeToken(code);
  } catch (err) {
    return res
      .status(400)
      .json({ message: "Invalid or expired exchange code" });
  }

  const { id, email, role } = decoded;

  const user = await UserModel.findById(id);
  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  const tokenPayload = { id: user._id, email, role };
  const accessToken = generateAccessToken(tokenPayload);
  const refreshToken = generateRefreshToken(tokenPayload);

  const MAX_TOKENS = 5;
  user.refreshTokens.push({ token: refreshToken });
  if (user.refreshTokens.length > MAX_TOKENS) {
    user.refreshTokens = user.refreshTokens.slice(-MAX_TOKENS);
  }
  await user.save();
  await revokeRefreshToken(req.cookies?.refreshToken);

  res
    .cookie("accessToken", accessToken, cookieOptions())
    .cookie("refreshToken", refreshToken, cookieOptions())
    .status(200)
    .json({ role: user.role, message: "Logged in successfully" });
});

export const refresh = catchAsync(async (req, res, next) => {
  const refreshToken = req.cookies.refreshToken;

  if (!refreshToken) {
    return res.status(401).json({ message: "There is no refreshToken" });
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, refreshToken_SECRET);
  } catch (error) {
    return next(new AppError(error.message, 401));
  }

  // If the browser still holds a valid access token for a DIFFERENT person
  // than this refresh token, the two cookies come from different sign-ins.
  // Never hand the older person's session back: end both and sign in again.
  const currentAccess = req.cookies.accessToken;
  if (currentAccess) {
    try {
      const access = jwt.verify(currentAccess, ACCESS_TOKEN_SECRET);
      if (String(access.id) !== String(decoded.id)) {
        console.warn(
          "refresh refused: access token and refresh token belong to different users",
        );
        await revokeRefreshToken(refreshToken);
        clearSessionCookies(res);
        return res
          .status(401)
          .json({ message: "Session mismatch, please sign in again" });
      }
    } catch {
      // An expired or invalid access token is exactly why we are refreshing.
    }
  }

  const user = await UserModel.findById(decoded.id);

  if (!user) {
    return next(new AppError("User not found", 404));
  }

  const tokenExists = user.refreshTokens.some((t) => t.token === refreshToken);

  if (!tokenExists) {
    return res.status(403).json({ message: "Token mismatch" });
  }

  const payload = {
    id: user._id,
    email: user.email,
    role: user.role,
  };

  const newAccessToken = generateAccessToken(payload);

  res
    .cookie("accessToken", newAccessToken, cookieOptions())
    .status(200)
    .json({ message: "Token refreshed" });
});

// Always ends the session on this browser, even when the access token has
// already expired or the refresh cookie is missing. (It used to need a valid
// access token, so a stale one made logout fail and left the old session's
// cookies in place.)
export const logout = catchAsync(async (req, res) => {
  await revokeRefreshToken(req.cookies?.refreshToken);
  clearSessionCookies(res);
  res.status(200).json({ message: "Logged out successfully" });
});
