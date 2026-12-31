// Who is counted and when. Pure rules.

/** choice: "ok", "no" or "" (not answered). refused: the browser says no. */
export function decide({ on, ask, choice, refused }) {
  if (!on || refused || choice === "no") return { collect: false, notice: false };
  if (choice === "ok") return { collect: true, notice: false };
  // The banner is only for asking first ("Ask before counting").
  return { collect: !ask, notice: ask };
}

export const browserSaysNo = (nav) =>
  nav?.doNotTrack === "1" || nav?.doNotTrack === "yes" || nav?.globalPrivacyControl === true;

export function mayStart({ search, framed, surface, launched }) {
  if (new URLSearchParams(search).get("insights") === "off") return false;
  // Telegram's web version shows mini apps in a frame.
  return !framed || (surface === "telegram" && Boolean(launched));
}

/** How far up the notice must sit so it covers no bar pinned to the bottom. */
export function noticeOffset(bars, viewport) {
  const covered = bars
    .filter((bar) => bar.bottom > bar.top && bar.bottom > viewport * 0.6 && bar.top < viewport)
    .map((bar) => viewport - bar.top);
  return Math.round(Math.max(0, ...covered)) + 8;
}

/** The same as a CSS length. A bar already leaves room for the phone's edge. */
export function noticeBottom(bars, viewport) {
  const offset = noticeOffset(bars, viewport);
  return offset > 8 ? `${offset}px` : "calc(8px + env(safe-area-inset-bottom, 0px))";
}

/** Runs work every `ms` only while switched on. */
export function createTicker(work, ms) {
  let timer = null;
  return (on) => {
    if (on && !timer) timer = setInterval(work, ms);
    if (!on && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
