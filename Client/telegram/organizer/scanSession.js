// The scans made since the app was opened. It guards the door: one request per
// code read, and a repeated code never shows a second "Let them in".
import { outcomeFromError, outcomeFromSuccess, readQr } from "./scanAnswers.js";

const HISTORY = 8;
const TIMEOUT_MS = 15_000;

const within = (promise, ms) => {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

export function createScanSession(send, { timeoutMs = TIMEOUT_MS, now = () => Date.now() } = {}) {
  let state = { phase: "idle", result: null, history: [] };
  let last = null; // { code, outcome }
  let count = 0;
  const listeners = new Set();

  const set = (changes) => {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  };

  const finish = (code, outcome) => {
    const retried = last?.code === code && last.outcome.kind === "unknown";
    const result = { ...outcome, ...(retried && outcome.kind === "refused" && { afterFailure: true }) };
    const again = last?.code === code;
    const earlier = again ? state.history.slice(1) : state.history;
    count += 1;
    last = { code, outcome: result };
    set({ phase: "result", result, history: [{ ...result, id: count, at: now() }, ...earlier].slice(0, HISTORY) });
  };

  const submit = async (code) => {
    const payload = readQr(code);
    if (!payload) return finish(code, { kind: "refused", foreign: true });
    set({ phase: "sending", result: null });
    let outcome;
    try {
      outcome = outcomeFromSuccess(await within(send(payload), timeoutMs));
    } catch (error) {
      outcome = outcomeFromError(error);
    }
    finish(code, outcome);
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async read(text) {
      const code = String(text ?? "").trim();
      if (!code || state.phase === "sending") return;
      if (last?.code === code) {
        // Cameras report a code many times; the answer on screen stands.
        if (state.phase === "result") return;
        if (last.outcome.kind !== "unknown") return set({ phase: "result", result: { kind: "repeat", previous: last.outcome } });
      }
      await submit(code);
    },
    /** Asked for by hand: send the last code again. */
    async recheck() {
      if (last && state.phase !== "sending") await submit(last.code);
    },
    next: () => set({ phase: "idle", result: null }),
  };
}
