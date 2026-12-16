import { UserModel } from "../models/user.model.js";
import { ACCESS_TOKEN_DAYS, SESSION_DAYS } from "../service/token.js";

const isProduction = () => process.env.NODE_ENV === "production";

// Same attributes the login cookies are set with. A cookie is only removed
// when the clearing header matches name, path and flags, so keep one copy.
export const sessionCookieFlags = () => ({
  httpOnly: true,
  secure: isProduction(),
  sameSite: isProduction() ? "none" : "lax",
  path: "/",
});

const DAY_MS = 24 * 60 * 60 * 1000;

// Each cookie lasts exactly as long as the token inside it. Without maxAge
// they would be dropped when the browser closes.
export const accessCookieOptions = () => ({
  ...sessionCookieFlags(),
  maxAge: ACCESS_TOKEN_DAYS * DAY_MS,
});
export const refreshCookieOptions = () => ({
  ...sessionCookieFlags(),
  maxAge: SESSION_DAYS * DAY_MS,
});

export const clearSessionCookies = (res) =>
  res
    .clearCookie("accessToken", sessionCookieFlags())
    .clearCookie("refreshToken", sessionCookieFlags());

/** Removes a refresh token from whoever holds it. Safe to call with nothing. */
export async function revokeRefreshToken(token) {
  if (!token || typeof token !== "string") return;
  await UserModel.updateMany(
    { "refreshTokens.token": token },
    { $pull: { refreshTokens: { token } } },
  );
}
