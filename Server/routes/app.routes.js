// The phone app's own routes. Buying and event work use the website's routes,
// with the app token (see utils/appScope.js).
import express from "express";
import rateLimit from "express-rate-limit";
import { appLogin, appLogout, appRegister, appRegisterOrganizer } from "../controllers/appAuth.controller.js";
import { appDeleteMe, appGetMe, appUpdateMe } from "../controllers/appAccount.controller.js";
import {
  appGetOrganizer,
  appShareEvent,
  appUpdateOrganizer,
  appUpdatePayment,
} from "../controllers/appOrganizer.controller.js";
import { requireApp } from "../middlewares/authenticateApp.js";
import { loginLimiter } from "../middlewares/loginLimiter.js";
import { getLimits } from "../service/platformLimits.service.js";

const appRouter = express.Router();

const limiter = (limit, options) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    ...options,
    message: { success: false, message: "Too many attempts, please wait a few minutes." },
    standardHeaders: true,
    legacyHeaders: false,
  });
const signInLimit = async () => (await getLimits()).loginAttempts;
const registerLimiter = limiter(signInLimit);
// Deleting asks for the password, so it is counted per account like a sign-in.
const deleteLimiter = limiter(signInLimit, { keyGenerator: (req) => req.user.id });
// Generous: a mobile network can put many people behind one address.
const accountLimiter = limiter(600);

appRouter.post("/login", loginLimiter, appLogin);
appRouter.post("/register", registerLimiter, appRegister);
appRouter.post("/register-organizer", registerLimiter, appRegisterOrganizer);

const signedIn = [accountLimiter, requireApp];
appRouter.post("/logout", signedIn, appLogout);
appRouter.get("/me", signedIn, appGetMe);
appRouter.patch("/me", signedIn, appUpdateMe);
appRouter.delete("/me", signedIn, deleteLimiter, appDeleteMe);
appRouter.get("/organizer", signedIn, appGetOrganizer);
appRouter.patch("/organizer", signedIn, appUpdateOrganizer);
appRouter.put("/organizer/payment", signedIn, appUpdatePayment);
appRouter.post("/organizer/events/:eventId/share", signedIn, appShareEvent);

export default appRouter;
