// Signing in to and up from the phone app.
import catchAsync from "../errors/catchAsync.js";
import AppError from "../errors/AppError.js";
import { UserModel } from "../models/user.model.js";
import { checkCredentials } from "../service/telegramAccount.service.js";
import { APP_SLOTS, ROLE_OF_SLOT, endAppSession, startAppSession } from "../service/appSession.service.js";
import { appSettings, describeMe } from "../service/appAccount.service.js";
import { createBuyerAccount, createOrganizerAccount } from "../service/accountSignup.service.js";
import { emailProblem, passwordProblem } from "../utils/credentials.js";
import { readNewOrganizer } from "../utils/organizerInput.js";

const MAX_EMAIL = 254;
const MAX_PASSWORD = 200;

const isText = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max;

const WRONG_ROLE = {
  buyer: { admin: "That is an organizer account. Sign in as an organizer." },
  organizer: { user: "That is not an organizer account." },
};
const NOT_IN_APP = "This account cannot be used in the app. Please use paysso.et.";

async function signedIn(req, res, user, slot, status = 200) {
  const token = await startAppSession(user._id, slot);
  await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  // So the request log and the admin activity list can say who signed in.
  req.user = { id: String(user._id), role: user.role };
  const me = await describeMe(user._id, slot);
  res.status(status).json({ success: true, token, me, ...appSettings() });
}

// POST /api/app/login
export const appLogin = catchAsync(async (req, res) => {
  const { email, password, slot } = req.body ?? {};
  if (!APP_SLOTS.includes(slot) || !isText(email, MAX_EMAIL) || !isText(password, MAX_PASSWORD)) {
    throw new AppError("Enter your email and password", 400);
  }
  const user = await checkCredentials(email, password);
  if (user.role !== ROLE_OF_SLOT[slot]) throw new AppError(WRONG_ROLE[slot][user.role] ?? NOT_IN_APP, 403);
  await signedIn(req, res, user, slot);
});

const nameOf = (value, max) => {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > max) throw new AppError("Enter your name", 400);
  return name;
};

async function readLogin({ email, password }) {
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  const problem = emailProblem(clean) || passwordProblem(password);
  if (problem) throw new AppError(problem, 400);
  if (await UserModel.exists({ email: clean })) throw new AppError("Email already exists", 400);
  return { email: clean, password };
}

// POST /api/app/register
export const appRegister = catchAsync(async (req, res) => {
  const body = req.body ?? {};
  const fullname = nameOf(body.fullname, 80);
  const user = await createBuyerAccount({ fullname, ...(await readLogin(body)) });
  await signedIn(req, res, user, "buyer", 201);
});

// POST /api/app/register-organizer
export const appRegisterOrganizer = catchAsync(async (req, res) => {
  const body = req.body ?? {};
  const details = {
    ...readNewOrganizer(body),
    firstName: nameOf(body.firstName, 60),
    lastName: nameOf(body.lastName, 60),
  };
  const user = await createOrganizerAccount({ ...details, ...(await readLogin(body)) });
  await signedIn(req, res, user, "organizer", 201);
});

// POST /api/app/logout
export const appLogout = catchAsync(async (req, res) => {
  await endAppSession(req.user.app.sessionId);
  res.json({ success: true });
});
