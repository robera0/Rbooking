// "No thanks": the visitor's id is dropped at once, and the server is asked to
// delete until it answers that it did. Kept small: it runs without the rest.
import { forgetIds, readVisitorId } from "./visit.js";

const PENDING = "paysso-insights-forget";
const MOST = 5;

const pending = (store) => {
  try {
    const list = JSON.parse(store.getItem(PENDING));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
const save = (store, list) =>
  (list.length ? store.setItem(PENDING, JSON.stringify(list)) : store.removeItem(PENDING));

export function queueForget(store) {
  const visitorId = readVisitorId(store);
  forgetIds(store);
  if (visitorId) save(store, [...new Set([...pending(store), visitorId])].slice(-MOST));
}

export async function sendForgets(base, store, send = fetch) {
  for (const visitorId of pending(store)) {
    try {
      const { status } = await send(`${base}/api/insights/forget`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ visitorId }),
        keepalive: true,
      });
      if (status === 204) save(store, pending(store).filter((id) => id !== visitorId));
    } catch {
      // Offline or blocked: asked again on the next page load.
    }
  }
}

export function settleForget(base, store, saidNo, send) {
  if (saidNo) queueForget(store);
  return sendForgets(base, store, send);
}
