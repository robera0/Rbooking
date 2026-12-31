// Random ids for the visitor and the visit, and a plain description of the device.

const VISITOR_KEY = "paysso-insights-visitor";
const VISIT_KEY = "paysso-insights-visit";
const QUIET_MS = 30 * 60 * 1000;

/** The storage given. Memory only holds what it would not keep (Telegram, private mode). */
export function memoryStore(storage) {
  let unsaved = {};
  const without = (key) => Object.fromEntries(Object.entries(unsaved).filter(([k]) => k !== key));
  return {
    getItem(key) {
      if (key in unsaved) return unsaved[key];
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        storage.setItem(key, value);
        unsaved = without(key);
      } catch {
        unsaved = { ...unsaved, [key]: String(value) };
      }
    },
    removeItem(key) {
      unsaved = without(key);
      try {
        storage.removeItem(key);
      } catch {
        // Blocked: there was nothing saved.
      }
    },
  };
}

let shared = null;
/** One store for the whole page, so every part sees the same ids. */
export function browserStore() {
  if (shared) return shared;
  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    // Blocked.
  }
  shared = memoryStore(storage);
  return shared;
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // randomUUID is missing on plain http addresses.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hex = [...bytes].map((b, i) => {
    const fixed = i === 6 ? (b & 15) | 64 : i === 8 ? (b & 63) | 128 : b;
    return fixed.toString(16).padStart(2, "0");
  }).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

const read = (store, key) => {
  try {
    return JSON.parse(store.getItem(key));
  } catch {
    return null;
  }
};

/** The current visit, or a new one after 30 quiet minutes. Saves it. */
export function loadVisit(store, now, source) {
  const known = store.getItem(VISITOR_KEY);
  const visitorId = known || newId();
  if (!known) store.setItem(VISITOR_KEY, visitorId);
  const saved = read(store, VISIT_KEY);
  const current = saved && known && now - saved.lastAt < QUIET_MS
    ? { ...saved, lastAt: now }
    : { visitId: newId(), isNew: !known, source, lastAt: now };
  store.setItem(VISIT_KEY, JSON.stringify(current));
  return { visitorId, visitId: current.visitId, isNew: current.isNew, source: current.source };
}

export const readVisitorId = (store) => store.getItem(VISITOR_KEY) ?? "";

export function forgetIds(store) {
  store.removeItem(VISITOR_KEY);
  store.removeItem(VISIT_KEY);
}

const pick = (agent, table) => Object.keys(table).find((name) => table[name].test(agent)) ?? "Other";
const SYSTEMS = { Android: /Android/i, iOS: /iPhone|iPad|iPod/i, Windows: /Windows/i, macOS: /Macintosh/i, Linux: /Linux/i };
const BROWSERS = {
  Telegram: /Telegram/i, Instagram: /Instagram/i, Facebook: /FBAN|FBAV/i, TikTok: /TikTok|BytedanceWebview/i,
  Edge: /Edg\//, Opera: /OPR\/|Opera/, Samsung: /SamsungBrowser/, Firefox: /Firefox|FxiOS/, Chrome: /Chrome|CriOS/, Safari: /Safari/,
};

export function deviceFrom({ agent = "", width = 0, language = "", connection = "" }) {
  const tablet = /iPad|Tablet/i.test(agent) || (/Android/i.test(agent) && !/Mobile/i.test(agent));
  const phone = !tablet && /Mobi|iPhone|Android/i.test(agent);
  return {
    type: tablet ? "tablet" : phone ? "phone" : "computer",
    os: pick(agent, SYSTEMS),
    browser: pick(agent, BROWSERS),
    screen: Math.round(width / 50) * 50,
    language,
    connection,
  };
}
