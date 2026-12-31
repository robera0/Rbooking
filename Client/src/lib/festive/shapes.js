// The numbers behind the decorations, apart from any drawing.
export const STEP = 6;
export const DEEPEST = 15;
const TAPER = 44;
const SAG = 20;
const LOOP_WIDTH = 190;
const BULBS_PER_LOOP = 5;
const SLOW_FRAME = 0.034;
const FEWEST_FLAKES = 10;

/** The most snow each spot can hold: uneven, and nothing at the two ends. */
const limitAt = (index, last) => {
  const edge = Math.min(1, (Math.min(index, last - index) * STEP) / TAPER);
  return DEEPEST * Math.sqrt(edge) * (0.75 + 0.25 * Math.sin(index * 0.23) * Math.sin(index * 0.071 + 1));
};

/** The snow on the card after a flake lands at `at`. */
export const settle = (drift, at, amount) =>
  drift.map((depth, index) => {
    const away = Math.abs(index - at);
    return away > 4 ? depth : Math.min(limitAt(index, drift.length - 1), depth + amount * (1 - away / 5));
  });

/** How far a card's outline lies below its top edge at `x`, near a rounded corner. */
export const cornerDrop = (x, width, radius) => {
  const inside = Math.max(0, radius - Math.min(x, width - x));
  return radius - Math.sqrt(radius * radius - inside * inside);
};

/** A wire hanging in loops across `width`, and where its bulbs are. */
export function hangBulbs(width) {
  const loops = Math.max(3, Math.round(width / LOOP_WIDTH));
  const span = width / loops;
  const starts = Array.from({ length: loops }, (_, loop) => loop * span);
  return {
    wire: `M0 0${starts.map((x) => ` Q${x + span / 2} ${SAG * 2} ${x + span} 0`).join("")}`,
    bulbs: starts.flatMap((x) =>
      Array.from({ length: BULBS_PER_LOOP }, (_, bulb) => {
        const t = (bulb + 0.5) / BULBS_PER_LOOP;
        return { x: x + span * t, y: 4 * SAG * t * (1 - t) };
      }),
    ),
  };
}

/** How many flakes to keep, given the average seconds per frame. */
export const thinner = (count, frame) => {
  if (frame <= SLOW_FRAME) return count;
  const half = Math.floor(count / 2);
  return half < FEWEST_FLAKES ? 0 : half;
};
