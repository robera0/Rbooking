// The super admin's Insights screens.
import catchAsync from "../errors/catchAsync.js";
import { readFilters } from "../service/insightQuery.js";
import { cached, clearReportCache } from "../service/insightCache.js";
import { flush } from "../service/insightBuffer.service.js";
import { summary } from "../service/insightSummary.service.js";
import { funnel } from "../service/insightFunnel.service.js";
import { sources } from "../service/insightSources.service.js";
import { pages } from "../service/insightPagesReport.service.js";
import { pageDetail } from "../service/insightPage.service.js";
import { events, searches } from "../service/insightEvents.service.js";
import { audience } from "../service/insightAudience.service.js";
import { issueList, setIssueState, visitDetail, visitList } from "../service/insightVisits.service.js";
import { findingsReport } from "../service/insightFindingsData.service.js";
import { exportCsv } from "../service/insightExport.service.js";
import { getInsightSettings, saveInsightSettings } from "../service/insightSettings.service.js";

const ok = (res, data) => res.status(200).json({ success: true, data });

const report = (name, work) =>
  catchAsync(async (req, res) => {
    const filters = readFilters(req.query);
    const key = JSON.stringify([name, filters.range.fromDay, filters.range.toDay, filters.surface, filters.device, req.query.path]);
    ok(res, await cached(key, () => work(filters, req.query)));
  });

export const reports = {
  summary: report("summary", summary),
  funnel: report("funnel", funnel),
  sources: report("sources", sources),
  pages: report("pages", pages),
  page: report("page", (filters, query) => pageDetail(filters, query.path)),
  events: report("events", events),
  searches: report("searches", searches),
  audience: report("audience", audience),
  findings: report("findings", findingsReport),
};

export const issues = catchAsync(async (req, res) => ok(res, await issueList(readFilters(req.query), req.query)));

export const updateIssue = catchAsync(async (req, res) => {
  const issue = await setIssueState(req.params.id, req.body?.state);
  clearReportCache();
  ok(res, issue);
});

export const visits = catchAsync(async (req, res) => {
  // So the visit being made right now can be looked up.
  await flush();
  ok(res, await visitList(readFilters(req.query), req.query));
});

export const visit = catchAsync(async (req, res) => ok(res, await visitDetail(req.params.visitId)));

export const download = catchAsync(async (req, res) => {
  const filters = readFilters(req.query);
  const csv = await exportCsv(filters, req.query.table);
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="insights-${req.query.table}-${filters.range.fromDay}-${filters.range.toDay}.csv"`,
  });
  res.send(csv);
});

export const settings = catchAsync(async (_req, res) => ok(res, await getInsightSettings()));

export const updateSettings = catchAsync(async (req, res) => ok(res, await saveInsightSettings(req, req.body)));
