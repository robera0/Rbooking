// Mostly wrong tries count: a whole gate team signs in behind one address.
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { getLimits } from "../service/platformLimits.service.js";
import { cleanUsername } from "../utils/usherCredentials.js";

const WINDOW_MS = 15 * 60 * 1000;
const NAMES_PER_ADDRESS = 5;
// Right passwords too: nobody signs in to one account this often.
const SIGN_INS_PER_NAME = 40;
const shared = {
  windowMs: WINDOW_MS,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many tries. Please wait 15 minutes." },
};
const nameAtAddress = (req) => `${ipKeyGenerator(req.ip ?? "")}|${cleanUsername(req.body?.username)}`;
const tries = async () => (await getLimits()).loginAttempts;

export const usherLoginLimiter = [
  rateLimit({ ...shared, limit: async () => (await tries()) * NAMES_PER_ADDRESS }),
  rateLimit({
    ...shared,
    limit: tries,
    keyGenerator: nameAtAddress,
  }),
  rateLimit({ ...shared, skipSuccessfulRequests: false, limit: SIGN_INS_PER_NAME, keyGenerator: nameAtAddress }),
];
