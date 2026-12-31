import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import { accountBlocked } from "../utils/accountState.js";
import { authenticateTelegram, hasBearer } from "./authenticateTelegram.js";
import { authenticateApp, bearerValue } from "./authenticateApp.js";
import { isAppToken } from "../service/appSession.service.js";

dotenv.config();

const ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET;

export const authenticateTokenMiddleware = async (req, res, next) => {
  // The super admin working for an organizer (middlewares/actAsOrganizer.js).
  if (req.actingUser) {
    req.user = req.actingUser;
    return next();
  }

  // The phone app and the Telegram mini app. A bad bearer token fails; no
  // falling back to a cookie.
  if (hasBearer(req)) {
    return isAppToken(bearerValue(req)) ? authenticateApp(req, res, next) : authenticateTelegram(req, res, next);
  }

  const token = req.cookies.accessToken;

  if (!token) return res.sendStatus(401);

  let user;
  try {
    user = jwt.verify(token, ACCESS_TOKEN_SECRET);
  } catch (error) {
    return res.status(403).json({ message: error.message });
  }
  try {
    if (await accountBlocked(user.id)) {
      return res.status(403).json({ message: "This account is suspended. Please contact Paysso support." });
    }
  } catch (error) {
    return next(error);
  }
  req.user = user;
  return next();
};
