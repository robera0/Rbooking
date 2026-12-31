import jwt from "jsonwebtoken";
import dotenv from "dotenv";
dotenv.config();

export const ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET;
export const REFRESH_TOKEN_SECRET = process.env.REFRESH_TOKEN_SECRET;

// How long someone stays signed in. The refresh token lasts the whole time;
// the access token stays short and is renewed from it, so an account that is
// suspended (its refresh tokens are removed) is shut out within days.
export const ACCESS_TOKEN_DAYS = 3;
export const SESSION_DAYS = 90;
// Signed-in devices kept per account; the oldest is dropped beyond this.
export const MAX_SESSIONS = 15;

export const generateAccessToken = (user) => {
  return jwt.sign(user, ACCESS_TOKEN_SECRET, { expiresIn: `${ACCESS_TOKEN_DAYS}d` });
};

export const generateRefreshToken = (user) => {
  return jwt.sign(user, REFRESH_TOKEN_SECRET, { expiresIn: `${SESSION_DAYS}d` });
};

// Short-lived, self-contained token used to hand off the Google OAuth
// result to the frontend for exchange. Signed rather than stored server
// side (e.g. in Redis) so this keeps working even when Redis isn't
// available/provisioned on the current host.
export const generateExchangeToken = (payload) => {
  return jwt.sign(payload, ACCESS_TOKEN_SECRET, { expiresIn: "2m" });
};

export const verifyExchangeToken = (token) => {
  return jwt.verify(token, ACCESS_TOKEN_SECRET);
};
