// How each page does, and everything known about one page.
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { InsightMap } from "../models/insightMap.model.js";
import { average, byKey, dayMatch, percent, visitMatch } from "./insightQuery.js";
import { BOUNCED } from "./insightSummary.service.js";

const perPage = (filters, kind, more = {}) =>
  InsightCount.aggregate([
    { $match: dayMatch(filters, { kind, ...more }) },
    { $group: { _id: "$page", n: { $sum: "$n" }, ms: { $sum: "$ms" } } },
  ]);

const visitFacts = (filters) =>
  InsightVisit.aggregate([
    { $match: visitMatch(filters) },
    {
      $facet: {
        entries: [{ $group: { _id: "$entry", n: { $sum: 1 }, bounced: { $sum: { $cond: [BOUNCED, 1, 0] } } } }],
        exits: [{ $group: { _id: "$exit", n: { $sum: 1 } } }],
        seen: [{ $unwind: "$seen" }, { $group: { _id: "$seen", n: { $sum: 1 } } }],
      },
    },
  ]);

// Clicks by kind, and how many views scrolled at least half way.
const mapFacts = (filters) =>
  InsightMap.aggregate([
    { $match: dayMatch(filters, { kind: { $in: ["click", "dead", "rage", "scroll"] } }) },
    { $project: { page: 1, kind: 1, n: 1, cells: { $objectToArray: { $ifNull: ["$cells", {}] } } } },
    {
      $set: {
        half: {
          $sum: {
            $map: {
              input: "$cells",
              in: { $cond: [{ $gte: [{ $toInt: { $arrayElemAt: [{ $split: ["$$this.k", "_"] }, 1] } }, 5] }, "$$this.v", 0] },
            },
          },
        },
      },
    },
    { $group: { _id: { page: "$page", kind: "$kind" }, n: { $sum: "$n" }, half: { $sum: "$half" } } },
  ]);

export async function pages(filters) {
  const [views, lcp, [facts], maps] = await Promise.all([
    perPage(filters, "view"), perPage(filters, "vital", { key: "LCP" }), visitFacts(filters), mapFacts(filters),
  ]);
  const [entries, exits, seen, speed] = [byKey(facts.entries), byKey(facts.exits), byKey(facts.seen), byKey(lcp)];
  const map = new Map(maps.map((m) => [`${m._id.page}|${m._id.kind}`, m]));
  const rows = views.map(({ _id: page, n, ms }) => {
    const scroll = map.get(`${page}|scroll`);
    return {
      page,
      views: n,
      visits: seen.get(page)?.n ?? 0,
      entries: entries.get(page)?.n ?? 0,
      bounceRate: percent(entries.get(page)?.bounced ?? 0, entries.get(page)?.n),
      exits: exits.get(page)?.n ?? 0,
      exitRate: Math.min(100, percent(exits.get(page)?.n ?? 0, seen.get(page)?.n)),
      avgActiveSeconds: n ? Math.round(ms / n / 1000) : 0,
      scrollHalf: scroll ? percent(scroll.half, scroll.n) : null,
      clicks: map.get(`${page}|click`)?.n ?? 0,
      dead: map.get(`${page}|dead`)?.n ?? 0,
      rage: map.get(`${page}|rage`)?.n ?? 0,
      lcpMs: speed.has(page) ? average(speed.get(page).ms, speed.get(page).n) : null,
    };
  });
  return { pages: rows.sort((a, b) => b.views - a.views) };
}
