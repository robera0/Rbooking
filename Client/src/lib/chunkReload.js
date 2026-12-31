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

// The visit counting file is often stopped by ad blockers. Its failure is not
// a missing page, so it must not reload and lose what someone typed.
const QUIET_FILE = "visit-notes";
let quietLoads = 0;

export async function loadWithoutReload(load) {
  quietLoads += 1;
  try {
    return await load();
  } finally {
    quietLoads -= 1;
  }
}

const isQuietFailure = (error) => {
  const message = String(error?.message ?? "");
  if (message.includes(QUIET_FILE)) return true;
  // Some browsers do not name the file; then only our own load can be it.
  return quietLoads > 0 && !/\.(js|css)\b/.test(message);
};

export const reloadOnMissingPageFile = (win) => {
  win.addEventListener("vite:preloadError", (event) => {
    if (isQuietFailure(event.payload)) return;
    if (!shouldReloadForMissingFile(win.sessionStorage, Date.now())) return;
    event.preventDefault();
    win.location.reload();
  });
};
