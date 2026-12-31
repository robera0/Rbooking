// Pulling a list down from its top asks for it again.
import { useEffect, useRef, useState } from "react";
import { tx } from "../../src/i18n/index.js";

const ENOUGH = 56;

export default function PullRefresh({ onRefresh }) {
  const mark = useRef(null);
  const latest = useRef(onRefresh);
  const [pulled, setPulled] = useState(0);
  latest.current = onRefresh;

  useEffect(() => {
    const scroller = mark.current.closest(".scroll");
    let from = null;
    let distance = 0;
    const set = (value) => {
      distance = value;
      setPulled(value);
    };
    const start = (event) => {
      from = scroller.scrollTop <= 0 ? event.touches[0].clientY : null;
    };
    const move = (event) => {
      if (from !== null) set(Math.max(0, Math.min(80, (event.touches[0].clientY - from) / 2)));
    };
    const end = () => {
      if (distance > ENOUGH) latest.current();
      from = null;
      set(0);
    };
    const listeners = { touchstart: start, touchmove: move, touchend: end, touchcancel: end };
    Object.entries(listeners).forEach(([name, listener]) => scroller.addEventListener(name, listener, { passive: true }));
    return () => Object.entries(listeners).forEach(([name, listener]) => scroller.removeEventListener(name, listener));
  }, []);

  return (
    <div ref={mark} className="pull" style={{ height: pulled }} aria-hidden="true">
      {pulled > 0 && <span>{pulled > ENOUGH ? tx("Release to refresh") : tx("Pull to refresh")}</span>}
    </div>
  );
}
