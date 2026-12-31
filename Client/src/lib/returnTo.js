// Where to go after signing in. Google and the "complete your profile" page
// leave the app or replace it, so the place is kept in this tab for a while.
const KEY = "paysso:return-to";
const KEPT_MS = 30 * 60 * 1000;
const SIGNING_IN = /^\/(login|sign_up|google-auth|complete-profile|forgot-password|reset-password)(\/|\?|$)/i;

const isOurs = (path) => typeof path === "string" && /^\/(?![/\\])/.test(path) && !SIGNING_IN.test(path);

/** The address of a router location, or "" when it is no place to return to. */
export const pathOf = (location) => {
  const path = location?.pathname ? `${location.pathname}${location.search ?? ""}` : "";
  return isOurs(path) ? path : "";
};

const storeOf = (given) => {
  try {
    return given ?? window.sessionStorage;
  } catch {
    return null;
  }
};

export function keepReturn(path, { store, now = Date.now() } = {}) {
  try {
    if (isOurs(path) && path !== "/") storeOf(store)?.setItem(KEY, JSON.stringify({ path, at: now }));
    else storeOf(store)?.removeItem(KEY);
  } catch {
    // Storage is off: the home page is shown instead.
  }
}

export function readReturn({ store, now = Date.now() } = {}) {
  try {
    const kept = JSON.parse(storeOf(store)?.getItem(KEY) ?? "null");
    return kept && now - kept.at < KEPT_MS && isOurs(kept.path) ? kept.path : "";
  } catch {
    return "";
  }
}

export function takeReturn(options = {}) {
  const path = readReturn(options);
  keepReturn("", options);
  return path;
}
