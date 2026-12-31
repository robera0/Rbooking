// Keeps phones and PCs from running an old copy of the site after a deploy.
//
// Why it is needed: the site is one hashed script (assets/main-XXXX.js) that
// index.html points to. If a browser keeps an old index.html, it keeps
// running the old script against the new server and pages can break until
// the person hard-refreshes (which phones cannot do). Here the page asks the
// server for a fresh index.html, compares the script name, and reloads itself
// when they differ.
// "main" since the Telegram app became a second page of the same build.
const BUNDLE = /\/assets\/(?:index|main)-[\w-]+\.js/;
const GUARD_KEY = "paysso_version_reload_at";
const GUARD_MS = 60 * 1000;

/** The script path in an index.html text, or "". */
export function bundleFromHtml(html) {
  return String(html ?? "").match(BUNDLE)?.[0] ?? "";
}

/** The script path this page is running, or "" (e.g. in dev). */
export function runningBundle(doc = document) {
  for (const script of doc.querySelectorAll("script[src]")) {
    const found = script.getAttribute("src")?.match(BUNDLE)?.[0];
    if (found) return found;
  }
  return "";
}

/** True only when both are known and different. */
export function isStale(running, latest) {
  return Boolean(running && latest && running !== latest);
}

/** Whether a reload was already done in the last minute (avoids loops). */
export function reloadedRecently(storage, now = Date.now()) {
  try {
    return now - Number(storage.getItem(GUARD_KEY) || 0) < GUARD_MS;
  } catch {
    return false;
  }
}

async function latestBundle(fetcher) {
  const response = await fetcher(`/index.html?v=${Date.now()}`, {
    cache: "no-store",
  });
  if (!response.ok) return "";
  return bundleFromHtml(await response.text());
}

/**
 * Reloads the page when a newer site version is live. Returns true when it
 * started a reload. Never throws; any failure just means "do nothing".
 */
export async function reloadIfStale({
  fetcher = (...args) => fetch(...args),
  doc = document,
  storage = window.sessionStorage,
  reload = () => window.location.reload(),
  now = Date.now(),
} = {}) {
  try {
    const running = runningBundle(doc);
    if (!running || reloadedRecently(storage, now)) return false;
    if (!isStale(running, await latestBundle(fetcher))) return false;
    storage.setItem(GUARD_KEY, String(now));
    reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * True when a field holds typed text. Buyers leave to the Telebirr or bank app
 * and come back; reloading then would wipe what they had filled in.
 */
export function hasTypedInput(doc = document) {
  return [...doc.querySelectorAll("input, textarea")].some(
    (field) =>
      !["checkbox", "radio", "hidden", "button", "submit"].includes(field.type) &&
      String(field.value ?? "").trim() !== "",
  );
}

/** Check on page load and whenever the person comes back to the tab. */
export function startVersionWatch() {
  reloadIfStale();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !hasTypedInput()) {
      reloadIfStale();
    }
  });
}
