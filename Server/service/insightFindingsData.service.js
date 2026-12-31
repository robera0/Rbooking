// Gathers the numbers the findings rules read.
import { InsightCount } from "../models/insightCount.model.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { dayMatch, visitMatch } from "./insightQuery.js";
import { funnel } from "./insightFunnel.service.js";
import { pages } from "./insightPagesReport.service.js";
import { events, searches } from "./insightEvents.service.js";
import { sources } from "./insightSources.service.js";
import { audience } from "./insightAudience.service.js";
import { issueList } from "./insightVisits.service.js";
import { findings, MIN } from "./insightFindings.service.js";

const perElement = (filters, kind, field, more = {}) =>
  InsightCount.aggregate([
    { $match: dayMatch(filters, { kind, ...more }) },
    { $group: { _id: { page: "$page", key: "$key" }, n: { $sum: `$${field}` } } },
    { $match: { n: { $gt: 0 } } },
    { $sort: { n: -1 } },
    { $limit: 500 },
  ]);

export async function findingsReport(filters) {
  const visits = await InsightVisit.countDocuments(visitMatch(filters));
  if (visits < MIN) return { findings: findings({ visits }), visits };
  const [steps, pageRows, elements, fields, lcp, issues, found, channel, who, shows] = await Promise.all([
    funnel(filters),
    pages(filters),
    perElement(filters, "button", "n2"),
    perElement(filters, "fieldLast", "n"),
    InsightCount.aggregate([
      { $match: dayMatch(filters, { kind: "vital", key: "LCP" }) },
      { $group: { _id: "$page", n: { $sum: "$n" } } },
    ]),
    issueList(filters, {}),
    searches(filters),
    sources(filters),
    audience(filters),
    events(filters),
  ]);
  const samples = new Map(lcp.map((r) => [r._id, r.n]));
  return {
    visits,
    findings: findings({
      visits,
      funnel: steps,
      pages: pageRows.pages.map((p) => ({ ...p, lcpSamples: samples.get(p.page) ?? 0 })),
      elements: elements.map((e) => ({ page: e._id.page, label: e._id.key, trouble: e.n })),
      fields: fields.map((f) => ({ page: f._id.page, name: f._id.key, stoppedHere: f.n })),
      issues: issues.issues,
      searches: found.searches,
      channels: channel.channels,
      visitGrid: who.visitGrid,
      orderGrid: who.orderGrid,
      events: shows.events,
    }),
  };
}
