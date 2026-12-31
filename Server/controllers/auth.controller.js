import { emailProblem, passwordProblem } from "../utils/credentials.js";
import { accountBlocked } from "../utils/accountState.js";
import {
  ACCESS_TOKEN_SECRET,
  generateRefreshToken,
  generateAccessToken,
  MAX_SESSIONS,
  verifyExchangeToken,
} from "../service/token.js";
import { hashPasswords, comparePassword } from "../service/password.js";
import { normalizeMethods, problemWithMethods } from "../service/savePaymentAccounts.service.js";
import { UserModel } from "../models/user.model.js";
import { createBuyerAccount } from "../service/accountSignup.service.js";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import AdminProfileService from "../service/adminProfile.service.js";
import UserService from "../service/user.service.js";
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import {
  clearSessionCookies,
  revokeRefreshToken,
  accessCookieOptions,
  refreshCookieOptions,
} from "../utils/sessionCookies.js";
import mongoose from "mongoose";
dotenv.config();

const refreshToken_SECRET = process.env.REFRESH_TOKEN_SECRET;


// The form sends its payment accounts as text.
const readMethods = (text) => {
  try {
    const methods = JSON.parse(text);
    return Array.isArray(methods) ? methods.filter((method) => method && typeof method === "object") : [];
  } catch {
    return [];
  }
};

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

    const sentMethods = readMethods(paymentMethods);
    // The form asks for a Telebirr account; CBE can be added next to it.
    if (!sentMethods.some((method) => method.provider === "Telebirr")) {
      return res.status(400).json({
        message: "A Telebirr payment method is required to register",
      });
    }
    const methodsProblem = problemWithMethods(sentMethods);
    if (methodsProblem) return res.status(400).json({ message: methodsProblem });
    const parsedPaymentMethods = normalizeMethods(sentMethods);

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
      .cookie("accessToken", accessToken, accessCookieOptions())
      .cookie("refreshToken", refreshToken, refreshCookieOptions())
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
  const problem = emailProblem(email) || passwordProblem(password);
  if (problem) return next(new AppError(problem, 400));

  const existingUser = await UserService.findByEmail(email);
  if (existingUser) return next(new AppError("Email already exists", 400));

  const newUser = await createBuyerAccount({ fullname, email, password });

  res.status(201).json({
    success: true,
    message: "User registered successfully",
    user: newUser,
  });
});

//
export const login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;
  if (typeof email !== "string" || typeof password !== "string") {
    return next(new AppError("Enter your email and password", 400));
  }

  const user = await UserService.findByEmail(email);

  if (!user) {
    return next(new AppError("No Paysso account uses this email. Check the spelling, or create an account.", 404));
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

  // Made with Google, so there is no password to compare.
  if (!user.password) {
    return next(new AppError("This account was made with Google. Press Continue with Google to log in.", 400));
  }

  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) {
    return res.status(401).json({ message: "Wrong password. Try again, or press Forgot password." });
  }

  const payload = {
    id: user._id,
    email: user.email,
    role: user.role,
  };

  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);
  user.lastLoginAt = new Date();
  user.refreshTokens.push({ token: refreshToken });
  if (user.refreshTokens.length > MAX_SESSIONS) {
    user.refreshTokens = user.refreshTokens.slice(-MAX_SESSIONS);
  }

  await user.save();
  // Signing in replaces whoever was signed in on this browser, so their old
  // refresh token cannot bring that session back later.
  await revokeRefreshToken(req.cookies?.refreshToken);

  // So the request log and the admin activity list can say who signed in.
  req.user = { id: String(payload.id), role: payload.role };

  res
    .cookie("accessToken", accessToken, accessCookieOptions())
    .cookie("refreshToken", refreshToken, refreshCookieOptions())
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
  if (await accountBlocked(user._id)) {
    return res.status(403).json({ message: "This account is suspended. Please contact Paysso support." });
  }

  const tokenPayload = { id: user._id, email, role };
  const accessToken = generateAccessToken(tokenPayload);
  const refreshToken = generateRefreshToken(tokenPayload);
  user.refreshTokens.push({ token: refreshToken });
  if (user.refreshTokens.length > MAX_SESSIONS) {
    user.refreshTokens = user.refreshTokens.slice(-MAX_SESSIONS);
  }
  await user.save();
  await revokeRefreshToken(req.cookies?.refreshToken);

  res
    .cookie("accessToken", accessToken, accessCookieOptions())
    .cookie("refreshToken", refreshToken, refreshCookieOptions())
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
  if (await accountBlocked(user._id)) {
    return res.status(403).json({ message: "This account is suspended. Please contact Paysso support." });
  }

  const payload = {
    id: user._id,
    email: user.email,
    role: user.role,
  };

  const newAccessToken = generateAccessToken(payload);

  res
    .cookie("accessToken", newAccessToken, accessCookieOptions())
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
