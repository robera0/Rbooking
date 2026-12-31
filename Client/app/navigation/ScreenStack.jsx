// Draws the screens on top of one another and slides them in and out. Screens
// behind stay as they were left.
import { useEffect, useRef, useState } from "react";
import { isRoot, transitionOf } from "./stack.js";
import { useSwipeBack } from "./useSwipeBack.js";

const SLIDE_MS = 250;

function useTransition(stack) {
  const [view, setView] = useState({ stack, kind: "", leaving: null });
  // Worked out while drawing, so the leaving screen is never taken down first.
  if (view.stack !== stack) {
    const kind = transitionOf(view.stack, stack);
    setView({ stack, kind, leaving: kind === "pop" ? view.stack.at(-1) : null });
  }
  useEffect(() => {
    if (!view.kind) return undefined;
    const timer = setTimeout(() => setView((current) => ({ ...current, kind: "", leaving: null })), SLIDE_MS + 20);
    return () => clearTimeout(timer);
  }, [view.kind, view.stack]);
  return view;
}

const classOf = (item, { top, leaving, kind }) => {
  const root = isRoot(item.route.name) ? " root" : "";
  if (item.id === leaving?.id) return `layer leave${root}`;
  return item.id === top.id && kind === "push" ? `layer enter${root}` : `layer${root}`;
};

export default function ScreenStack({ stack, onBack, children }) {
  const { kind, leaving } = useTransition(stack);
  const released = useRef(0);
  const { dragged, handlers } = useSwipeBack(stack.length > 1, onBack);
  if (dragged) released.current = dragged;
  const top = stack.at(-1);
  const under = stack.at(-2);
  const layers = leaving && !stack.some((item) => item.id === leaving.id) ? [...stack, leaving] : stack;

  return (
    <div className="stack" {...handlers}>
      {layers.map((item) => {
        const shown = item.id === top.id || item.id === leaving?.id || ((kind === "push" || dragged > 0) && item.id === under?.id);
        const style = {
          ...(item.id === top.id && dragged > 0 && { transform: `translateX(${dragged}px)` }),
          ...(item.id === leaving?.id && { "--from": `${released.current}px` }),
          ...(!shown && { visibility: "hidden" }),
        };
        return (
          <div key={item.id} className={classOf(item, { top, leaving, kind })} style={style} {...(item.id !== top.id && { inert: "" })}>
            {children(item)}
          </div>
        );
      })}
    </div>
  );
}
