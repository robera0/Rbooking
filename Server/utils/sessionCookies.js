import { UserModel } from "../models/user.model.js";

const isProduction = () => process.env.NODE_ENV === "production";

// Same attributes the login cookies are set with. A cookie is only removed
// when the clearing header matches name, path and flags, so keep one copy.
export const sessionCookieFlags = () => ({
  httpOnly: true,
  secure: isProduction(),
  sameSite: isProduction() ? "none" : "lax",
  path: "/",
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
