// Plain sentences made from the report numbers by fixed rules. Pure: each rule
// needs a minimum sample before it says anything.

import { channelWords, pageWords } from "../utils/insightWords.js";

export const MIN = 30;
// One hour of the week needs this many before it is worth posting for.
const HOUR_MIN = 10;
const LEVELS = ["bad", "warn", "info", "good"];
const STEP_WORDS = {
  event_view: "opening an event", tier_pick: "choosing a ticket", order_start: "starting an order",
  order_made: "making the order", pay_view: "seeing how to pay", receipt_send: "sending the receipt",
  receipt_ok: "having the receipt accepted",
};
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
// People are meant to leave after these.
const NATURAL_END = /ticket|^tg:\/pay$|verify/;

const finding = (level, title, why, link) => ({ level, title, why, link });
const share = (part, whole) => Math.round((part / whole) * 100);
const top = (rows, value) => [...rows].sort((a, b) => value(b) - value(a))[0];
const pageLink = (page) => `/insights/pages?path=${encodeURIComponent(page)}`;

function biggestDrop({ funnel }) {
  const drops = funnel.buying.slice(1).map((s, i) => ({ step: s.step, before: funnel.buying[i], after: s.visits }))
    .filter((d) => d.before.visits >= MIN)
    .map((d) => ({ ...d, lost: 1 - d.after / d.before.visits }));
  const worst = top(drops, (d) => d.lost);
  if (!worst || worst.lost < 0.3) return [];
  return [finding("bad", `${share(worst.lost, 1)}% stop before ${STEP_WORDS[worst.step] ?? worst.step}`,
    `${worst.before.visits} visits got to ${STEP_WORDS[worst.before.step] ?? worst.before.step}, only ${worst.after} went on.`,
    "/insights/funnel")];
}

function deviceGap({ funnel }) {
  const rate = (device) => {
    const rows = funnel.split.filter((s) => s.device === device);
    const at = (step) => rows.reduce((sum, r) => sum + (r.buying.find((b) => b.step === step)?.visits ?? 0), 0);
    const seen = at("event_view");
    return seen >= MIN ? { device, value: at("receipt_ok") / seen } : null;
  };
  const sides = [rate("phone"), rate("computer")];
  if (sides.includes(null)) return [];
  const [low, high] = [...sides].sort((a, b) => a.value - b.value);
  if (high.value <= 0 || low.value >= high.value / 2) return [];
  return [finding("bad", `Buying works much worse on a ${low.device}`,
    `${share(low.value, 1)}% of ${low.device} visitors to an event pay, against ${share(high.value, 1)}% on a ${high.device}.`,
    "/insights/funnel")];
}

function leaving({ pages }) {
  const rows = pages.filter((p) => p.visits >= MIN && !NATURAL_END.test(p.page) && p.exits / p.visits >= 0.6);
  const worst = top(rows, (p) => p.exits / p.visits);
  return worst ? [finding("warn", `Many people leave from ${pageWords(worst.page)}`,
    `${share(worst.exits, worst.visits)}% of the ${worst.visits} visits that saw it ended there.`, pageLink(worst.page))] : [];
}

function stuckClicks({ pages, elements }) {
  return pages.filter((p) => p.clicks >= MIN && (p.dead + p.rage) / p.clicks > 0.03)
    .sort((a, b) => b.dead + b.rage - (a.dead + a.rage))
    .slice(0, 3)
    .map((p) => {
      const element = top(elements.filter((e) => e.page === p.page), (e) => e.trouble);
      return finding("warn", element ? `"${element.label}" on ${pageWords(p.page)} does not respond as expected` : `Clicks do nothing on ${pageWords(p.page)}`,
        `${p.dead} clicks did nothing and ${p.rage} were angry repeats, out of ${p.clicks}.`, pageLink(p.page));
    });
}

function stoppingField({ fields }) {
  const total = fields.reduce((sum, f) => sum + f.stoppedHere, 0);
  const worst = top(fields, (f) => f.stoppedHere);
  if (total < MIN || !worst) return [];
  return [finding("warn", `People give up at the "${worst.name}" field on ${pageWords(worst.page)}`,
    `It was the last field for ${worst.stoppedHere} of ${total} people who left a form.`, pageLink(worst.page))];
}

function slowPage({ pages }) {
  const worst = top(pages.filter((p) => p.lcpSamples >= MIN && p.lcpMs > 4000), (p) => p.lcpMs);
  return worst ? [finding("warn", `Slow to show: ${pageWords(worst.page)}`,
    `The main content takes ${(worst.lcpMs / 1000).toFixed(1)} seconds on average.`, pageLink(worst.page))] : [];
}

function topError({ issues }) {
  const worst = top(issues.filter((i) => i.visitors >= 3), (i) => i.visitors);
  return worst ? [finding("bad", `An error hits people: ${worst.text}`,
    `Seen in ${worst.visitors} visits, on ${pageWords(worst.page)}.`, "/insights/problems")] : [];
}

function emptySearch({ searches }) {
  const total = searches.reduce((sum, s) => sum + s.times, 0);
  const worst = top(searches.filter((s) => s.noResults >= 5), (s) => s.noResults);
  return total >= MIN && worst ? [finding("info", `People search for "${worst.term}" and find nothing`,
    `${worst.noResults} searches for it had no result.`, "/insights/events")] : [];
}

function channels({ channels: rows }) {
  const known = rows.filter((c) => c.visits >= MIN);
  const silent = top(known.filter((c) => c.paidOrders === 0), (c) => c.visits);
  const best = top(known.filter((c) => c.paidOrders > 0), (c) => c.conversion);
  return [
    ...(silent ? [finding("warn", `${channelWords(silent.name)} brings visits but no sales`,
      `${silent.visits} visits and no paid order.`, "/insights/sources")] : []),
    ...(best ? [finding("good", `${channelWords(best.name)} turns visitors into buyers best`,
      `${best.conversion}% of its visits paid.`, "/insights/sources")] : []),
  ];
}

// Orders say more than visits; visits are used while no hour has enough orders.
function postingHours({ orderGrid, visitGrid }) {
  const busiest = (grid) => top(grid.flatMap((hours, day) => hours.map((n, hour) => ({ day, hour, n }))), (slot) => slot.n);
  const clear = [[busiest(orderGrid), "paid orders"], [busiest(visitGrid), "visits"]].find(([slot]) => slot?.n >= HOUR_MIN);
  if (!clear) return [];
  const [best, what] = clear;
  return [finding("info", `Post around ${DAYS[best.day]} ${best.hour}:00`,
    `That hour has the most ${what} (${best.n}), Ethiopian time zone, 24-hour clock.`, "/insights/audience")];
}

function unsoldEvents({ events }) {
  return events.filter((e) => e.visits >= MIN && e.paidOrders === 0)
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 3)
    .map((e) => finding("warn", `${e.name}: many look, nobody pays`,
      `${e.visits} visits saw it and there is no paid order. Check the price, date and ticket types.`, "/insights/events"));
}

const RULES = [biggestDrop, deviceGap, topError, leaving, stuckClicks, stoppingField, slowPage, unsoldEvents, channels, emptySearch, postingHours];

export function findings(data) {
  if (data.visits < MIN) {
    return [finding("info", "Not enough data yet", `Findings start after ${MIN} visits; there are ${data.visits} in these days.`, "/insights")];
  }
  return RULES.flatMap((rule) => rule(data)).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
}
