// What the visitor answered. Kept apart so the settings line can use it
// without loading the tracker.

const KEYS = { counting: "paysso-insights-choice" };
export const CHOICE_EVENT = "insights-choice";
let memory = {};

export function getChoice(which = "counting") {
  try {
    return window.localStorage.getItem(KEYS[which]) ?? memory[which] ?? "";
  } catch {
    return memory[which] ?? "";
  }
}

export function setChoice(value, which = "counting") {
  memory = { ...memory, [which]: value };
  try {
    window.localStorage.setItem(KEYS[which], value);
  } catch {
    // Blocked storage: remembered until the page closes.
  }
  window.dispatchEvent(new CustomEvent(CHOICE_EVENT, { detail: { which, value } }));
}

/** The answer changed in another tab: tell this one too. */
export function watchOtherTabs(win) {
  win.addEventListener("storage", ({ key, newValue }) => {
    const which = Object.keys(KEYS).find((name) => KEYS[name] === key);
    if (!which) return;
    const value = newValue ?? "";
    memory = { ...memory, [which]: value };
    win.dispatchEvent(new CustomEvent(CHOICE_EVENT, { detail: { which, value } }));
  });
}
