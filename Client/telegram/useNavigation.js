// The screens behind one another. A screen with unsaved work can hold the person
// there until they say they want to leave.
import { useCallback, useEffect, useRef, useState } from "react";
import { backStack, isRoot, routeFromStartParam } from "./lib/route.js";

const startStack = (session) => {
  const route = routeFromStartParam(session.startParam);
  return route.name === "orgEvents" && !session.organizerToken ? [{ name: "events" }] : backStack(route);
};

export function useNavigation(session) {
  const [stack, setStack] = useState([{ name: "events" }]);
  const guard = useRef(null);
  const startParam = session?.startParam;

  useEffect(() => {
    if (startParam) setStack(startStack(session));
    // Only the link that opened the app; later changes to the session are not one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startParam]);
  // Braces on purpose: scrollTo returns a promise in newer browsers.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stack]);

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
        setStack((current) => (isRoot(route.name) ? [route] : [...current, route]));
      }),
    [guarded],
  );
  const replace = useCallback((route) => setStack((current) => [...current.slice(0, -1), route]), []);
  const reset = useCallback((routes) => setStack(routes), []);
  const back = useCallback(
    () => guarded(() => setStack((current) => (current.length > 1 ? current.slice(0, -1) : current))),
    [guarded],
  );
  return { route: stack.at(-1), deep: stack.length > 1, go, replace, reset, back, guarded, setGuard };
}
