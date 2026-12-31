import { movedAlone } from "./clickRules.js";

// Did anything happen after a click? Page changes, scrolling, focus moving and
// requests count. Things that were already changing on their own do not.

const ATTRIBUTES = [
  "class", "open", "hidden", "disabled", "src", "href", "value", "data-state",
  "aria-expanded", "aria-selected", "aria-pressed", "aria-checked",
];

export function watchChanges(signal) {
  let changes = [];
  let clicks = [];
  let pulseAt = 0;
  let focus = { at: 0, target: null };
  const now = () => performance.now();
  const pulse = () => {
    pulseAt = now();
  };

  const observer = new MutationObserver((records) => {
    const at = now();
    const kept = records
      .filter((r) => !(r.target.parentElement ?? r.target).closest?.("[data-insights-ui]"))
      .map((r) => ({ target: r.target, at }));
    changes = [...changes.filter((c) => at - c.at < 3000), ...kept].slice(-300);
  });
  observer.observe(document.body, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES,
  });
  signal.addEventListener("abort", () => observer.disconnect());
  window.addEventListener("scroll", pulse, { signal, capture: true, passive: true });
  window.addEventListener("focusin", (e) => {
    focus = { at: now(), target: e.target };
  }, { signal, capture: true });

  const happenedSince = (clickAt, pressed) => {
    const noisy = new Set(changes.filter((c) => movedAlone(c, clicks, clickAt)).map((c) => c.target));
    const focusMoved = focus.at >= clickAt && !pressed.contains(focus.target);
    return pulseAt >= clickAt || focusMoved || changes.some((c) => c.at >= clickAt && !noisy.has(c.target));
  };
  const clicked = () => {
    const at = now();
    clicks = [...clicks.filter((c) => at - c < 3000), at];
    return at;
  };
  return { pulse, happenedSince, clicked };
}
