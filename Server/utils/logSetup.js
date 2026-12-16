// Sends what the code already prints, crashes, and calls to outside services
// into the application log.
import axios from "axios";
import { logEvent } from "./logger.js";

const REPEAT_MS = 60_000;
const lastSeen = new Map();
// Without Redis every request prints the same line; once a minute is enough.
const isRepeat = (first) => {
  if (typeof first !== "string" || !first.startsWith("Redis")) return false;
  const now = Date.now();
  if (now - (lastSeen.get(first) ?? 0) < REPEAT_MS) return true;
  lastSeen.set(first, now);
  return false;
};

/** Copies what the code prints into the log. Returns an undo. */
export function captureConsole() {
  const original = { log: console.log, warn: console.warn, error: console.error };
  for (const [method, level] of [["log", "info"], ["warn", "warn"], ["error", "error"]]) {
    console[method] = (...args) => {
      original[method](...args);
      if (!isRepeat(args[0])) logEvent(level, "console", { args });
    };
  }
  return () => Object.assign(console, original);
}

/** Records a crash before Node stops the app; it does not keep it running. */
export function logCrashes() {
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    logEvent("error", "crash", { origin, error });
  });
}

/** Logs how each call to an outside service went (bank receipts, Spotify). */
export function logOutgoing(client = axios) {
  const describe = (config) => ({
    method: config?.method?.toUpperCase(),
    url: `${config?.baseURL ?? ""}${config?.url ?? ""}`.split("?")[0],
    ms: config?.startedAt ? Date.now() - config.startedAt : undefined,
  });
  client.interceptors.request.use((config) => ({ ...config, startedAt: Date.now() }));
  client.interceptors.response.use(
    (response) => {
      logEvent("info", "outgoing", {
        ...describe(response.config),
        status: response.status,
        reply: response.data,
      });
      return response;
    },
    (error) => {
      logEvent("error", "outgoing", {
        ...describe(error.config),
        status: error.response?.status,
        reply: error.response?.data,
        reason: error.code || error.message,
      });
      return Promise.reject(error);
    },
  );
}
