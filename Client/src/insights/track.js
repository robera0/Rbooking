// The only part the app calls. It is tiny and never throws: events wait here
// until the rest of the tracker has loaded.

const LIMIT = 50;
let waiting = [];
let sink = null;
let off = false;
let screen = null;

const hand = (event) => {
  try {
    sink(event);
  } catch {
    // Tracking must never break the app.
  }
};

export function emit(event) {
  if (off) return;
  const stamped = { at: Date.now(), ...event };
  if (sink) hand(stamped);
  else waiting = [...waiting.slice(1 - LIMIT), stamped];
}

export const track = (name, details) => emit({ type: "step", name, details });
export const noteIssue = (issue) => emit({ type: "issue", ...issue });

/** The page on screen. Remembered, so it can be counted again after "OK". */
export function showScreen(path, eventId = "") {
  screen = { type: "screen", path, eventId };
  emit(screen);
}

export function connect(handler) {
  sink = handler;
  const queued = waiting;
  waiting = [];
  queued.forEach(hand);
}

export function switchOff() {
  off = true;
  sink = null;
  waiting = [];
}

export function switchOn() {
  if (!off) return;
  off = false;
  // The page was noted while off only if it changes, so say where we are.
  if (screen) emit({ ...screen, at: Date.now() });
}
