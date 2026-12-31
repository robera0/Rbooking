// The stack of screens. A screen with unsaved work can hold the person there
// until they say they want to leave (as in the Telegram app).
import { useCallback, useRef, useState } from "react";
import { changeCount } from "../api.js";
import { entry, pop, push, replaceTop, resetTo } from "./stack.js";

export function useStack() {
  const [stack, setStack] = useState(() => [entry({ name: "events" }, 0)]);
  const ids = useRef(1);
  const guard = useRef(null);
  const take = (count = 1) => {
    const first = ids.current;
    ids.current += count;
    return first;
  };

  /** `ask` resolves to true when the person may leave. Null to stop asking. */
  const setGuard = useCallback((ask) => {
    guard.current = ask;
  }, []);
  const guarded = useCallback((action) => {
    if (!guard.current) return action();
    return guard.current().then((leave) => leave && action());
  }, []);
  const go = useCallback(
    (route, also) =>
      guarded(() => {
        also?.();
        const id = take();
        setStack((current) => push(current, route, id, changeCount()));
      }),
    [guarded],
  );
  const replace = useCallback((route) => {
    const id = take();
    setStack((current) => replaceTop(current, route, id));
  }, []);
  const reset = useCallback((routes) => setStack(resetTo(routes, take(routes.length))), []);
  const back = useCallback(() => guarded(() => setStack((current) => pop(current, changeCount()))), [guarded]);

  return { stack, route: stack.at(-1).route, canGoBack: stack.length > 1, go, replace, reset, back, guarded, setGuard };
}
