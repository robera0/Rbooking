// What a buyer had chosen before they were sent to sign in: ticket type, number
// and phone. Kept in this tab only, and forgotten after an hour.
import { normalizeEthiopianPhone } from "./phone.js";

const KEY = "paysso:order-draft";
const KEPT_MS = 60 * 60 * 1000;

const storeOf = (given) => {
  try {
    return given ?? window.sessionStorage;
  } catch {
    return null;
  }
};

export function saveDraft({ eventId, ticketId, quantity, phone }, { store, now = Date.now() } = {}) {
  try {
    storeOf(store)?.setItem(KEY, JSON.stringify({ eventId, ticketId, quantity, phone, at: now }));
  } catch {
    // Storage is off: the buyer chooses again.
  }
}

export function readDraft(eventId, { store, now = Date.now() } = {}) {
  try {
    const draft = JSON.parse(storeOf(store)?.getItem(KEY) ?? "null");
    return draft && draft.eventId === eventId && now - draft.at < KEPT_MS ? draft : null;
  } catch {
    return null;
  }
}

export function clearDraft({ store } = {}) {
  try {
    storeOf(store)?.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

/** The number as people here write it: 0911 234 567. "" when it is not one. */
export function localPhone(value) {
  const digits = normalizeEthiopianPhone(value).slice(4);
  return digits ? `0${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}` : "";
}
