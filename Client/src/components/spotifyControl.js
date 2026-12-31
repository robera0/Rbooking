// One player per song, shared by the player itself and any play button on the
// page, so two players can never play the same song at once.
//
// A song is "idle", "loading" (clicked, no sound yet), "playing" or
// "unavailable" (Spotify could not be reached).
const registry = new Map();
const states = new Map();
const listeners = new Map();
const timers = new Map();

// Long enough for a slow phone connection.
const GIVE_UP_MS = 40_000;
// iPhones report "paused" for a moment while a song is starting. If it stays
// that way, the browser refused to play and the button comes back.
const STILL_PAUSED_MS = 3_000;

const keyFor = (type, id) => `${type}:${id}`;
const stateOf = (key) => states.get(key) ?? "idle";

const giveUpAfter = (key, ms) => {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => setState(key, "idle"), ms));
};

const setState = (key, state) => {
  clearTimeout(timers.get(key));
  timers.delete(key);
  if (state === "loading") giveUpAfter(key, GIVE_UP_MS);
  states.set(key, state);
  (listeners.get(key) || []).forEach((fn) => fn(state));
};

export const registerSpotifyController = (type, id, controller) => {
  const key = keyFor(type, id);
  registry.set(key, controller);
  // Clicked while the player was still loading. Spotify keeps this command
  // until its player is ready.
  if (stateOf(key) === "loading") controller.play?.();
  else setState(key, "idle");
};

export const unregisterSpotifyController = (type, id) => {
  const key = keyFor(type, id);
  registry.delete(key);
  if (stateOf(key) !== "idle") setState(key, "idle");
};

export const spotifyUnavailable = (type, id) => setState(keyFor(type, id), "unavailable");

/** What Spotify reports about the song. */
export const spotifyUpdate = (type, id, { isPaused, isBuffering }) => {
  const key = keyFor(type, id);
  if (stateOf(key) === "loading" && (isPaused || isBuffering)) {
    giveUpAfter(key, isPaused ? STILL_PAUSED_MS : GIVE_UP_MS);
    return;
  }
  const starting = isBuffering && stateOf(key) !== "playing";
  const next = isPaused ? "idle" : starting ? "loading" : "playing";
  if (next !== stateOf(key)) setState(key, next);
};

export const toggleSpotify = (type, id) => {
  const key = keyFor(type, id);
  const controller = registry.get(key);
  const active = stateOf(key) === "playing" || stateOf(key) === "loading";
  setState(key, active ? "idle" : "loading");
  if (active) controller?.pause?.();
  else controller?.play?.();
};

export const subscribeSpotify = (type, id, fn) => {
  const key = keyFor(type, id);
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(fn);
  fn(stateOf(key));
  return () => listeners.get(key)?.delete(fn);
};
