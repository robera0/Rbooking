import express from "express";
import {
  login,
  refresh,
  logout,
  registerAdmin,
  register,
  googleExchange,
} from "../controllers/auth.controller.js";

import { authenticateTokenMiddleware } from "../middlewares/authenticateToken.js";
import {
  updateUser,
  completeProfile,
  user,
} from "../controllers/user.controller.js";
import { upload } from "../controllers/events.controller.js";
import { signupClub } from "../controllers/club.controller.js";
import { singleImage } from "../utils/imageUpload.js";
import rateLimit from "express-rate-limit";
import passport from "../config/googleAuth.js";
import {
  resetPassword,
  verifyEmail,
} from "../controllers/forgetPassword.controller.js";
import { generateExchangeToken } from "../service/token.js";
const authRouter = express.Router();

const resetLimiter = (max) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: max,
    message: { success: false, message: "Too many attempts. Try again later." },
    standardHeaders: true,
    legacyHeaders: false,
  });

// Google OAuth
authRouter.get(
  "/google",
  passport.authenticate("google", {
    scope: ["profile", "email"],
    prompt: "select_account",
  }),
);

authRouter.get(
  "/google/callback",
  passport.authenticate("google", {
    failureRedirect: "/login",
    session: false,
    prompt: "select_account consent",
  }),
  async (req, res) => {
    console.log("Google callback hit!");
    console.log("user:", req.user);
    // The browser is still on the backend's own domain (api.paysso.et) at
    // this point, while the app itself lives on a different domain
    // (paysso.et). Setting the session cookie here would bind it to the
    // wrong domain, so instead we hand the frontend a short-lived signed
    // token; the frontend exchanges it through its own same-origin /api
    // proxy (see /google/exchange below), which is what actually sets the
    // cookie on the right domain. Signed rather than stored server-side so
    // this doesn't depend on Redis being available.
    try {
      const user = req.user;
      if (!user) {
        return res.redirect(
          (process.env.CLIENT_URL || "http://localhost:5173") +
            "/login?error=NoUser",
        );
      }

      const exchangeCode = generateExchangeToken({
        id: user._id,
        email: user.email,
        role: user.role,
      });

      const isNewUser = user.isNewUser || !user.isProfileComplete;

      const redirectUrl = `${process.env.CLIENT_URL || "http://localhost:5173"}/google-auth?isNewUser=${isNewUser}&code=${exchangeCode}`;
      res.redirect(redirectUrl);
    } catch (err) {
      console.error("OAuth error:", err);
      res.redirect(
        (process.env.CLIENT_URL || "http://localhost:5173") +
          "/login?error=OAuthFail",
      );
    }
  },
);
authRouter.get("/user", authenticateTokenMiddleware, user);
authRouter.post("/signup/user", register);
authRouter.post("/signup/admin", upload.single("coverPage"), registerAdmin);
authRouter.post("/signup/club-owner", singleImage("coverPage"), signupClub);

authRouter.post("/login", login);
authRouter.post("/forgot-password", resetLimiter(5), verifyEmail);
authRouter.post("/reset-password", resetLimiter(10), resetPassword);
authRouter.post("/google/exchange", googleExchange);
// No login required: logging out must work with an expired session too.
authRouter.post("/logout", logout);
authRouter.post("/tokens", refresh);

authRouter.use(authenticateTokenMiddleware);
authRouter.route("/user").get(user).put(updateUser);
authRouter.route("/complete-profile").put(completeProfile);

export default authRouter;
