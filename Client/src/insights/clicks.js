// Clicks, angry clicks, clicks that did nothing, and buttons that are steps.
import { addClick, cellOf, labelFor, looksPressable } from "./clickRules.js";
import { isPrivatePage } from "./pages.js";

const PRESS = "a,button,summary,[role=button],[role=tab],[data-track],[data-card],[data-step]";

function describe(el, page) {
  const inPrivate = Boolean(el.closest("[data-private]") || el.querySelector("[data-private]"));
  const tag = el.tagName.toLowerCase();
  return {
    tag,
    role: el.getAttribute("role"),
    track: el.dataset?.track,
    aria: el.getAttribute("aria-label"),
    // Private text is not even read.
    text: inPrivate ? "" : String(el.innerText ?? el.textContent ?? "").slice(0, 200),
    inPrivate,
    privatePage: isPrivatePage(page),
    inNav: Boolean(el.closest("nav")),
  };
}

const actsOutside = (el) =>
  el.matches("a[target=_blank], a[download], a[href^='tel:'], a[href^='mailto:'], [data-step=share]");

const pressable = (el, target) =>
  looksPressable({
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute("role"),
    card: el.hasAttribute("data-card"),
    pointer: getComputedStyle(target).cursor === "pointer",
    outside: actsOutside(el),
  });

const stepOf = (el) => ({
  how: el.dataset.stepHow,
  name: el.dataset.stepName,
  to: el.dataset.stepTo,
  method: el.dataset.stepMethod,
});

export function watchClicks({ signal, add, step, page, changes }) {
  let recent = [];

  const checkDead = (el, item, clickAt) => {
    setTimeout(() => {
      if (!signal.aborted && !changes.happenedSince(clickAt, el)) add({ ...item, k: "dead" });
    }, 1000);
  };

  const onClick = (event) => {
    const clickAt = changes.clicked();
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !page() || target.closest("[data-insights-ui]")) return;
    const stepped = target.closest("[data-step]");
    if (stepped) step(stepped.dataset.step, stepOf(stepped));
    // A key press "click" has no place on the page.
    if (event.detail === 0 && !event.clientX && !event.clientY) return;
    const el = target.closest(PRESS) ?? target;
    const item = {
      k: "click",
      page: page(),
      ...cellOf(event.pageX, event.pageY, document.documentElement.clientWidth),
      h: document.documentElement.scrollHeight,
      label: labelFor(describe(el, page())),
      tag: el.tagName.toLowerCase(),
      at: Date.now(),
    };
    add(item);
    const next = addClick(recent, { x: event.pageX, y: event.pageY, at: event.timeStamp });
    recent = next.recent;
    // Plus and minus buttons are meant to be pressed quickly.
    if (next.rage && !el.closest("[data-repeat]")) add({ ...item, k: "rage" });
    if (pressable(el, target)) checkDead(el, item, clickAt);
  };

  window.addEventListener("click", onClick, { signal, capture: true });
}
