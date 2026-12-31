// One count for every way of signing in with a password, so two addresses do
// not give twice the guesses.
import rateLimit from "express-rate-limit";
import { getLimits } from "../service/platformLimits.service.js";

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: async () => (await getLimits()).loginAttempts,
  message: {
    success: false,
    message: "Too many login attempts, please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});
