import { useEffect, useRef, useState } from "react";

export const SLIDE_MS = 6000;
const SWIPE_PX = 50;

// Rotates through the slides, pausing on keyboard focus and for people who
// prefer reduced motion. Swiping works on touch screens.
export function useCarousel(count, resetKey) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const touchX = useRef(null);

  useEffect(() => setIndex(0), [resetKey]);

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return undefined;
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    if (reduceMotion || paused || count < 2) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setIndex((current) => (current + 1) % count);
      }
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [reduceMotion, paused, count, index]);

  const go = (next) => setIndex((next + count) % count);
  const current = index < count ? index : 0;

  return {
    index: current,
    go,
    paused,
    reduceMotion,
    handlers: {
      // No pause on hover: the banner fills the screen, so a resting mouse
      // would stop it for good. Keyboard users still get it held still.
      onFocusCapture: (e) => setPaused(e.target.matches(":focus-visible")),
      onBlurCapture: () => setPaused(false),
      onTouchStart: (e) => {
        touchX.current = e.touches[0].clientX;
      },
      onTouchEnd: (e) => {
        if (touchX.current === null) return;
        const moved = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(moved) > SWIPE_PX) go(current + (moved < 0 ? 1 : -1));
      },
    },
  };
}
