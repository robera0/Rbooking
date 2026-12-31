// Snow falling over the page and settling on one card. Drawn on a canvas that
// never takes a tap. The flakes are moved in place: this runs on every frame.
import { cornerDrop, DEEPEST, settle, STEP, thinner } from "./shapes.js";

const AREA_PER_FLAKE = 7000;
const MOST_FLAKES = 110;
const CHECK_EVERY = 90;
const LANDS_FROM = 1.6;

const newFlake = (width, y) => {
  const near = Math.random();
  return { x: Math.random() * width, y, r: 1 + near * 2.3, speed: 22 + near * 42, alpha: 0.35 + near * 0.5, sway: Math.random() * 6.28 };
};

function drawDrift(ctx, box, drift, radius) {
  if (box.bottom < 0 || Math.max(...drift) < 0.6) return;
  const last = drift.length - 1;
  const outline = drift.map((depth, index) => {
    const x = Math.min(box.width - 4, Math.max(4, (index / last) * box.width));
    return { x: box.left + x, y: box.top + cornerDrop(x, box.width, radius), depth };
  });
  ctx.beginPath();
  outline.forEach(({ x, y, depth }) => ctx.lineTo(x, y - depth));
  [...outline].reverse().forEach(({ x, y }) => ctx.lineTo(x, y + 2));
  const shade = ctx.createLinearGradient(0, box.top - DEEPEST, 0, box.top + 12);
  shade.addColorStop(0, "#ffffff");
  shade.addColorStop(1, "#cfd9e6");
  ctx.fillStyle = shade;
  ctx.fill();
}

/** Starts the snow. `getCard` gives the element it settles on, if any. Returns a function that ends it. */
export function startSnow(canvas, getCard) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  let width = 0;
  let height = 0;
  let flakes = [];
  let card = { element: null, width: 0, radius: 0, drift: [] };
  let previous = 0;
  let timed = { frames: 0, seconds: 0 };
  let frame = 0;

  const resize = () => {
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const widthChanged = window.innerWidth !== width;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * density;
    canvas.height = height * density;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    // A phone's address bar changes the height while scrolling: keep the flakes.
    if (!widthChanged) return;
    const count = Math.min(MOST_FLAKES, Math.round((width * height) / AREA_PER_FLAKE));
    flakes = Array.from({ length: count }, () => newFlake(width, -Math.random() * height));
  };

  const boxOfCard = () => {
    const element = getCard();
    if (!element) return null;
    const box = element.getBoundingClientRect();
    if (element !== card.element || box.width !== card.width) {
      const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      card = { element, width: box.width, radius, drift: new Array(Math.ceil(box.width / STEP) + 1).fill(0) };
    }
    return box;
  };

  const lands = (flake, before, box) => {
    if (!box || flake.r < LANDS_FROM) return false;
    const spot = Math.round((flake.x - box.left) / STEP);
    if (spot < 0 || spot >= card.drift.length) return false;
    const top = box.top - card.drift[spot];
    if (before > top || flake.y < top) return false;
    card = { ...card, drift: settle(card.drift, spot, flake.r * 0.55) };
    return true;
  };

  const draw = (now) => {
    const passed = Math.max(0, (now - previous) / 1000);
    const step = Math.min(0.05, passed);
    previous = now;
    timed = { frames: timed.frames + 1, seconds: timed.seconds + Math.min(0.25, passed) };
    if (timed.frames >= CHECK_EVERY) {
      flakes = flakes.slice(0, thinner(flakes.length, timed.seconds / timed.frames));
      timed = { frames: 0, seconds: 0 };
    }
    ctx.clearRect(0, 0, width, height);
    if (flakes.length === 0) return;
    const box = boxOfCard();
    ctx.fillStyle = "#ffffff";
    flakes.forEach((flake) => {
      const before = flake.y;
      flake.y += flake.speed * step;
      flake.x += Math.sin(now / 1400 + flake.sway) * 14 * step;
      if (lands(flake, before, box) || flake.y > height + 6) Object.assign(flake, newFlake(width, -8));
      ctx.globalAlpha = flake.alpha;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.r, 0, 6.3);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (box) drawDrift(ctx, box, card.drift, card.radius);
    frame = requestAnimationFrame(draw);
  };

  const run = () => {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    previous = performance.now();
    timed = { frames: 0, seconds: 0 };
    frame = requestAnimationFrame(draw);
  };

  resize();
  run();
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", run);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", run);
  };
}
