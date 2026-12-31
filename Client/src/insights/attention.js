// Where the mouse rests, how far down people scroll and which parts they look at.
import { cellOf, isSeen } from "./clickRules.js";

const IDLE_MS = 30_000;

const depth = () => {
  const height = Math.max(1, document.documentElement.scrollHeight);
  return Math.min(10, Math.floor(((window.scrollY + window.innerHeight) / height) * 10));
};

const fresh = () => ({ cells: {}, deepest: 0, sections: {}, sent: false });

function watchInput(signal, onMouse) {
  let lastInput = Date.now();
  const used = () => {
    lastInput = Date.now();
  };
  const options = { signal, capture: true, passive: true };
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((type) => window.addEventListener(type, used, options));
  window.addEventListener("pointermove", (e) => {
    used();
    if (e.pointerType === "mouse") onMouse({ x: e.pageX, y: e.pageY });
  }, options);
  return () => document.visibilityState === "visible" && Date.now() - lastInput < IDLE_MS;
}

export function watchAttention({ signal, add, page }) {
  let now = fresh();
  let mouse = null;
  const active = watchInput(signal, (position) => {
    mouse = position;
  });

  const sample = setInterval(() => {
    if (!mouse) return;
    const { x, y } = cellOf(mouse.x, mouse.y, document.documentElement.clientWidth);
    now = { ...now, cells: { ...now.cells, [`${x}_${y}`]: (now.cells[`${x}_${y}`] ?? 0) + 1 } };
    mouse = null;
  }, 250);
  signal.addEventListener("abort", () => clearInterval(sample));
  window.addEventListener("scroll", () => {
    now = { ...now, deepest: Math.max(now.deepest, depth()) };
  }, { signal, passive: true });

  const look = () => {
    now = { ...now, deepest: Math.max(now.deepest, depth()) };
    const names = [...document.querySelectorAll("[data-section]")]
      .filter((el) => isSeen(el.getBoundingClientRect(), window.innerHeight))
      .map((el) => el.dataset.section);
    const sections = [...new Set(names)].reduce((all, name) => ({ ...all, [name]: (all[name] ?? 0) + 1000 }), now.sections);
    now = { ...now, sections };
  };

  // Scroll depth and sections are sent once per page view; the mouse as it comes.
  const send = (name) => {
    const at = Date.now();
    if (Object.keys(now.cells).length) {
      add({ k: "move", page: name, h: document.documentElement.scrollHeight, cells: now.cells, at });
      now = { ...now, cells: {} };
    }
    if (now.sent || !name) return;
    add({ k: "scroll", page: name, to: now.deepest, at });
    Object.entries(now.sections).forEach(([section, ms]) => add({ k: "section", page: name, name: section, ms, at }));
    now = { ...now, sent: true };
  };

  return {
    /** Once a second. Returns the active time to add. */
    tick() {
      if (!active() || !page()) return 0;
      look();
      return 1000;
    },
    hidden: () => send(page()),
    leave(name) {
      send(name);
      now = fresh();
    },
  };
}
