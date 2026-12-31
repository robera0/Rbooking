// Error messages drawn on the page, and the router's "page broke" screen.

// The door and sales screens may name a person, so their messages are not read.
const NAMES_PEOPLE = /^(\/admin|tg:\/(sales|scan))/;

export function watchAlerts({ issue, page }) {
  const seen = new WeakMap();
  return function look() {
    const crash = document.querySelector("#root > h2");
    if (crash?.textContent.startsWith("Unexpected Application Error") && !seen.has(crash)) {
      seen.set(crash, true);
      issue({ kind: "route", text: crash.nextElementSibling?.textContent || "Page failed to draw" });
    }
    if (NAMES_PEOPLE.test(page())) return;
    document.querySelectorAll('[role="alert"]').forEach((el) => {
      if (el.closest("[data-private],[data-insights-ui]") || el.querySelector("[data-private]")) return;
      const text = el.textContent.trim();
      if (!text || text.length > 200 || seen.get(el) === text) return;
      seen.set(el, text);
      issue({ kind: "message", text });
    });
  };
}
