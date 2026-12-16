// Pages are downloaded one at a time as they're opened. After a new version is
// uploaded, an already-open tab may ask for a page file that no longer exists;
// reloading picks up the new version.
const KEY = "paysso-reloaded-at";
const QUIET_MS = 30_000;

export const shouldReloadForMissingFile = (storage, now) => {
  try {
    if (now - Number(storage.getItem(KEY) || 0) < QUIET_MS) return false;
    storage.setItem(KEY, now);
    return true;
  } catch {
    // Without storage there is no way to stop a reload loop, so don't start one.
    return false;
  }
};

export const reloadOnMissingPageFile = (win) => {
  win.addEventListener("vite:preloadError", (event) => {
    if (!shouldReloadForMissingFile(win.sessionStorage, Date.now())) return;
    event.preventDefault();
    win.location.reload();
  });
};
