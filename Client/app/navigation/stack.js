// The screens behind one another. Pure rules; useStack.js adds the guard and
// draws them.
export const BUYER_TABS = ["events", "tickets", "account"];
export const ORGANIZER_TABS = ["orgEvents", "scan", "account"];
export const isRoot = (name) => BUYER_TABS.includes(name) || ORGANIZER_TABS.includes(name);
export const rootOf = (mode) => (mode === "organizer" ? "orgEvents" : "events");

/** `seen`: how many changes had been saved when it was last on top. */
export const entry = (route, id) => ({ id, route, version: 0, seen: 0 });

export const push = (stack, route, id, changes = 0) =>
  isRoot(route.name)
    ? [entry(route, id)]
    : [...stack.slice(0, -1), { ...stack.at(-1), seen: changes }, entry(route, id)];

export const replaceTop = (stack, route, id) => [...stack.slice(0, -1), entry(route, id)];

export const resetTo = (routes, firstId) => routes.map((route, index) => entry(route, firstId + index));

/** A screen uncovered after something was saved is drawn again. */
export function pop(stack, changes = 0) {
  if (stack.length < 2) return stack;
  const under = stack.at(-2);
  const fresh = changes > under.seen ? { ...under, seen: changes, version: under.version + 1 } : under;
  return [...stack.slice(0, -2), fresh];
}

/** How to move from one stack to the next: "push", "pop" or nothing. */
export function transitionOf(before, after) {
  const was = before.at(-1);
  const is = after.at(-1);
  if (!was || !is || was.id === is.id) return "";
  if (after.some((item) => item.id === was.id)) return "push";
  return before.some((item) => item.id === is.id) ? "pop" : "";
}
