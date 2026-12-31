// One stretch of counting: from "allowed" until "No thanks".
import { createCollector } from "./collector.js";
import { buildBatches, keepItem } from "./outbox.js";
import { watchChanges } from "./changes.js";
import { watchClicks } from "./clicks.js";
import { watchAttention } from "./attention.js";
import { watchFields } from "./fields.js";
import { watchVitals } from "./vitals.js";
import { watchAlerts } from "./alerts.js";
import { loadVisit } from "./visit.js";
import { watchStaying } from "./staying.js";

const SEND_EVERY_S = 15;
const SEND_AT = 100;
// A step like these means the form was not abandoned.
const SUBMITS = new Set(["order_start", "receipt_send", "signin_try", "signup_try", "org_published"]);

function createSender({ url, header, store, source, extras, allowed, page }) {
  let items = [];
  let activeMs = 0;
  let visit = loadVisit(store, Date.now(), source);

  const flush = () => {
    if (!allowed()) return;
    // The page on screen, so its time is counted even when nothing else happened.
    const about = { visitId: visit.visitId, visitorId: visit.visitorId, isNew: visit.isNew, source: visit.source };
    const body = { ...header, ...about, ...(page() && { page: page() }), ...extras() };
    const batches = buildBatches(body, items, { now: Date.now(), activeMs });
    items = [];
    activeMs = 0;
    batches.forEach((batch) => send(url, batch));
  };
  return {
    flush,
    push(item) {
      items = keepItem(items, item);
      if (items.length >= SEND_AT) flush();
    },
    active(ms) {
      activeMs += ms;
      if (ms) visit = loadVisit(store, Date.now(), visit.source);
    },
  };
}

// Silent either way: a failed count is simply lost.
function send(url, body) {
  try {
    if (navigator.sendBeacon?.(url, new Blob([body], { type: "text/plain" }))) return;
    fetch(url, { method: "POST", body, headers: { "Content-Type": "text/plain" }, credentials: "include", keepalive: true }).catch(() => {});
  } catch {
    // Offline or blocked.
  }
}

function wire(signal, sender, onItem) {
  let fields = null;
  const add = (item) => {
    sender.push(item);
    onItem(item);
    if (item.k === "step" && SUBMITS.has(item.name)) fields?.submitted();
  };
  const attention = watchAttention({ signal, add, page: () => collect.page() });
  const vitals = watchVitals({ signal, add });
  const onLeave = (page) => {
    attention.leave(page);
    fields.leave(page);
    vitals.flush(page);
  };
  const collect = createCollector({ add, onLeave, whenStaying: watchStaying(signal) });
  fields = watchFields({ signal, add, page: collect.page });
  return { add, attention, fields, vitals, collect };
}

function lifecycle(signal, sender, { attention, fields, vitals, collect }) {
  const away = (closing) => {
    attention.hidden();
    vitals.flush(collect.page());
    if (closing) fields.leave(collect.page());
    sender.flush();
  };
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && away(false), { signal });
  window.addEventListener("pagehide", () => away(true), { signal });
}

export function startSession({ onItem = () => {}, ...settings }) {
  const stopper = new AbortController();
  const { signal } = stopper;
  let parts = null;
  const sender = createSender({ ...settings, page: () => parts?.collect.page() });
  const changes = watchChanges(signal);
  parts = wire(signal, sender, onItem);
  const { collect, add, attention } = parts;
  const step = (name, details) => collect({ type: "step", name, details, at: Date.now() });
  const look = watchAlerts({ issue: (i) => collect({ type: "issue", ...i, at: Date.now() }), page: collect.page });
  watchClicks({ signal, add, step, page: collect.page, changes });
  lifecycle(signal, sender, parts);

  let seconds = 0;
  const timer = setInterval(() => {
    sender.active(attention.tick());
    look();
    seconds += 1;
    if (seconds % SEND_EVERY_S === 0) sender.flush();
  }, 1000);
  signal.addEventListener("abort", () => clearInterval(timer));

  return {
    handle(event) {
      // A new page or a request is something happening after a click.
      if (event.type === "screen" || event.type === "api") changes.pulse();
      collect(event);
    },
    page: collect.page,
    stop: () => stopper.abort(),
  };
}
