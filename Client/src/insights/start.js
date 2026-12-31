// Decides whether the tracker may run at all, then loads it after first paint.
import { noteIssue, showScreen, switchOff, switchOn } from "./track.js";
import { browserSaysNo, mayStart } from "./consentRules.js";
import { CHOICE_EVENT, getChoice, watchOtherTabs } from "./choice.js";
import { settleForget } from "./forget-me.js";
import { browserStore } from "./visit.js";
import { loadWithoutReload } from "../lib/chunkReload.js";

let options = null;
let loading = null;

const framed = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

const load = () => {
  // A blocked or missing counting file must never reload the page.
  loading ??= loadWithoutReload(() => import("./visit-notes.js"))
    .then((notes) => notes.run(options))
    .catch(() => {
      loading = null;
    });
};

const afterPaint = (work) => {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    work();
  };
  requestAnimationFrame(() => setTimeout(once, 0));
  // A hidden tab draws no frames.
  setTimeout(once, 3000);
};

function watchErrors() {
  window.addEventListener("error", (event) => {
    const where = event.filename ? `${event.filename.split("?")[0]}:${event.lineno}` : "";
    if (event.message) noteIssue({ kind: "js", text: event.message, where, stack: event.error?.stack });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    // Failed requests are already counted as requests.
    if (!reason || reason.isAxiosError || reason.status !== undefined || /abort|cancel/i.test(reason.name)) return;
    noteIssue({ kind: "js", text: String(reason.message ?? reason), stack: reason.stack });
  });
}

function watchRouter(router) {
  showScreen(router.state.location.pathname);
  router.subscribe((state) => {
    showScreen(state.location.pathname);
    Object.values(state.errors ?? {}).forEach((error) => {
      noteIssue({ kind: "route", text: error?.statusText || error?.message || "Page failed to open" });
    });
  });
}

const forgetIfRefused = () => {
  const saidNo = getChoice() === "no" || browserSaysNo(navigator);
  settleForget(options.base, browserStore(), saidNo).catch(() => {});
};

// Also a "No thanks" or "OK" given in another tab.
function watchChoice() {
  watchOtherTabs(window);
  window.addEventListener(CHOICE_EVENT, ({ detail }) => {
    if (detail.which !== "counting") return;
    if (detail.value === "no") {
      switchOff();
      forgetIfRefused();
    }
    if (detail.value !== "ok") return;
    switchOn();
    load();
  });
}

/** surface "web" (with the router) or "telegram" (with base and token). */
export function startInsights(given) {
  try {
    options = given;
    const launched = /tgWebAppData/.test(window.location.hash) || Boolean(window.Telegram?.WebApp?.initData);
    if (!mayStart({ search: window.location.search, framed: framed(), surface: given.surface, launched })) {
      return switchOff();
    }
    watchErrors();
    if (given.router) watchRouter(given.router);
    watchChoice();
    forgetIfRefused();
    if (browserSaysNo(navigator) || getChoice() === "no") return switchOff();
    afterPaint(load);
  } catch {
    switchOff();
  }
}
