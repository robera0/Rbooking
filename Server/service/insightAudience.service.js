// Who visits, on what, and when.
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightCount } from "../models/insightCount.model.js";
import { TIMEZONE } from "../utils/insightRange.js";
import { average, dayMatch, percent, visitMatch } from "./insightQuery.js";
import { orderGrid } from "./insightOrders.service.js";

const FIELDS = {
  devices: "$device.type", os: "$device.os", browsers: "$device.browser",
  languages: "$device.language", connections: "$device.connection",
};
const count = (key) => [{ $group: { _id: key, n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, { $limit: 30 }];
const at = { date: "$startedAt", timezone: TIMEZONE };

// Seven rows (Monday first) of 24 hours.
const grid = (rows) =>
  Array.from({ length: 7 }, (_, day) =>
    Array.from({ length: 24 }, (_, hour) => rows.find((r) => r._id.day === day + 1 && r._id.hour === hour)?.n ?? 0));

const speedRows = (filters) =>
  InsightCount.aggregate([
    { $match: dayMatch(filters, { kind: "netVital" }) },
    { $group: { _id: "$key", n: { $sum: "$n" }, ms: { $sum: "$ms" }, poor: { $sum: "$n2" } } },
    { $sort: { _id: 1 } },
  ]);

export async function audience(filters) {
  const [[facts], orders, speed] = await Promise.all([
    InsightVisit.aggregate([
      { $match: visitMatch(filters) },
      {
        $facet: {
          ...Object.fromEntries(Object.entries(FIELDS).map(([name, key]) => [name, count(key)])),
          kind: count("$isNew"),
          hours: [{ $group: { _id: { day: { $isoDayOfWeek: at }, hour: { $hour: at } }, n: { $sum: 1 } } }],
        },
      },
    ]),
    orderGrid(filters),
    speedRows(filters),
  ]);
  const lists = Object.fromEntries(Object.keys(FIELDS).map((name) =>
    [name, facts[name].map((r) => ({ name: r._id || "unknown", visits: r.n }))]));
  const of = (isNew) => facts.kind.find((r) => r._id === isNew)?.n ?? 0;
  return {
    ...lists,
    visitors: { new: of(true), returning: of(false) },
    visitGrid: grid(facts.hours),
    orderGrid: grid(orders),
    speed: speed.map((r) => {
      const [connection, name] = r._id.split(":");
      return { connection, name, samples: r.n, average: average(r.ms, r.n), poorRate: percent(r.poor, r.n) };
    }),
  };
}
