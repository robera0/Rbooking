// One page: the maps, its sections, buttons and form fields.
import { InsightCount } from "../models/insightCount.model.js";
import { InsightMap } from "../models/insightMap.model.js";
import { Event } from "../models/events.model.js";
import { ClubModel } from "../models/club.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { eventPath } from "../utils/eventLink.js";
import { PAGES } from "../utils/insightNames.js";
import AppError from "../errors/AppError.js";
import { average, dayMatch } from "./insightQuery.js";
import { INSIGHT_LIMITS } from "../utils/insightLimits.js";

const KINDS = ["click", "dead", "rage", "move", "scroll"];
// Pages anyone can open, which the admin panel may show behind the map.
const PUBLIC = [
  "/", "/event", "/venues", "/contact", "/event_sports", "/club/rsvp", "/login", "/sign_up",
  "/forgot-password", "/termsAndConditions", "/admin/register", "/club/register",
];

async function samplePath(page) {
  if (PUBLIC.includes(page)) return page;
  if (page === "/events/:eventId") {
    const event = await Event.findOne({ status: "published", deletedAt: null }).sort({ createdAt: -1 }).select("name adminId").lean();
    if (!event) return null;
    const owner = await AdminProfile.findOne({ $or: [{ _id: event.adminId }, { userId: event.adminId }] }).select("organizationName").lean();
    return eventPath(event, owner?.organizationName);
  }
  if (page === "/club/rsvp/:clubId") {
    const club = await ClubModel.findOne({ isActive: true }).select("_id").lean();
    return club ? `/club/rsvp/${club._id}` : null;
  }
  return null;
}

async function pageMaps(filters, page) {
  const match = dayMatch(filters, { page });
  const [cells, totals] = await Promise.all([
    InsightMap.aggregate([
      { $match: match },
      { $project: { kind: 1, cells: { $objectToArray: { $ifNull: ["$cells", {}] } } } },
      { $unwind: "$cells" },
      { $group: { _id: { kind: "$kind", cell: "$cells.k" }, n: { $sum: "$cells.v" } } },
    ]),
    InsightMap.aggregate([{ $match: match }, { $group: { _id: "$kind", n: { $sum: "$n" }, height: { $max: "$height" } } }]),
  ]);
  const maps = Object.fromEntries(KINDS.map((kind) => [kind, {
    total: totals.find((t) => t._id === kind)?.n ?? 0,
    cells: Object.fromEntries(cells.filter((c) => c._id.kind === kind).map((c) => [c._id.cell, c.n])),
  }]));
  return { maps, height: Math.min(INSIGHT_LIMITS.pageHeight, Math.max(0, ...totals.map((t) => t.height ?? 0))) };
}

const named = (filters, page, kind) =>
  InsightCount.aggregate([
    { $match: dayMatch(filters, { kind, page }) },
    { $group: { _id: "$key", n: { $sum: "$n" }, ms: { $sum: "$ms" }, n2: { $sum: "$n2" } } },
    { $sort: { n: -1, n2: -1, _id: 1 } },
    { $limit: 100 },
  ]);

const fieldRows = (fields, last) => {
  const stops = new Map(last.map((r) => [r._id, r.n]));
  const names = [...new Set([...fields.map((f) => f._id), ...stops.keys()])];
  return names.map((name) => {
    const f = fields.find((row) => row._id === name) ?? { n: 0, ms: 0, n2: 0 };
    return { name, entered: f.n, avgSeconds: Math.round(average(f.ms, f.n) / 100) / 10, leftEmpty: f.n2, stoppedHere: stops.get(name) ?? 0 };
  });
};

export async function pageDetail(filters, page) {
  if (!PAGES.includes(page)) throw new AppError("Unknown page", 400);
  const [maps, sections, buttons, fields, last, sample] = await Promise.all([
    pageMaps(filters, page),
    named(filters, page, "section"),
    named(filters, page, "button"),
    named(filters, page, "field"),
    named(filters, page, "fieldLast"),
    samplePath(page),
  ]);
  return {
    page,
    samplePath: sample,
    height: maps.height,
    maps: maps.maps,
    sections: sections.map((s) => ({ name: s._id, seen: s.n, avgSeconds: Math.round(average(s.ms, s.n) / 100) / 10 })),
    buttons: buttons.map((b) => ({ label: b._id, clicks: b.n, trouble: b.n2 })),
    fields: fieldRows(fields, last),
  };
}
