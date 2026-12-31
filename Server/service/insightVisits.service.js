// Single visits, and the list of problems.
import mongoose from "mongoose";
import { InsightVisit } from "../models/insightVisit.model.js";
import { InsightIssue } from "../models/insightIssue.model.js";
import { PAGES, STEPS } from "../utils/insightNames.js";
import AppError from "../errors/AppError.js";
import { visitMatch } from "./insightQuery.js";

const PAGE_SIZE = 25;
const TROUBLE = ["rage", "dead", "errors", "retries"];

const idFilter = (value, label) => {
  if (typeof value !== "string" || value.length !== 24 || !mongoose.isValidObjectId(value)) throw new AppError(`Unknown ${label}`, 400);
  return new mongoose.Types.ObjectId(value);
};

// One person or one order is searched over everything kept, unless dates are given.
function listMatch(filters, query) {
  const { startedAt, ...rest } = visitMatch(filters);
  const whole = (query.userId || query.orderId) && !query.from && !query.to;
  const and = [];
  if (query.trouble) {
    const kinds = TROUBLE.includes(query.trouble) ? [query.trouble] : TROUBLE;
    and.push({ $or: kinds.map((kind) => ({ [`trouble.${kind}`]: { $gt: 0 } })) });
  }
  // Reached this step but never got as far as an accepted receipt.
  if (STEPS.includes(query.step)) and.push({ [`steps.${query.step}`]: { $exists: true } }, { "steps.receipt_ok": { $exists: false } });
  if (PAGES.includes(query.page)) and.push({ $or: [{ seen: query.page }, { entry: query.page }] });
  return {
    ...rest,
    ...(!whole && { startedAt }),
    ...(query.userId && { userId: idFilter(query.userId, "person") }),
    ...(query.orderId && { orders: idFilter(query.orderId, "order") }),
    ...(and.length && { $and: and }),
  };
}

const present = (v) => ({
  visitId: v.visitId,
  surface: v.surface,
  userId: v.userId ? String(v.userId) : null,
  isNew: Boolean(v.isNew),
  startedAt: v.startedAt,
  lastAt: v.lastAt,
  activeSeconds: Math.round((v.activeMs ?? 0) / 1000),
  pages: v.pages ?? 0,
  entry: v.entry ?? null,
  exit: v.exit ?? null,
  device: v.device ?? {},
  source: v.source ?? {},
  steps: Object.entries(v.steps ?? {}).sort((a, b) => a[1] - b[1]).map(([name, at]) => ({ name, at })),
  trouble: { rage: 0, dead: 0, errors: 0, retries: 0, ...v.trouble },
  orders: (v.orders ?? []).map(String),
  hasRecording: Boolean(v.recordingUrl),
});

export async function visitList(filters, query) {
  const match = listMatch(filters, query);
  const page = Math.min(1000, Math.max(1, Number.parseInt(query.p, 10) || 1));
  const [rows, total] = await Promise.all([
    InsightVisit.find(match).select("-timeline").sort({ startedAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    InsightVisit.countDocuments(match),
  ]);
  return { visits: rows.map(present), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function visitDetail(visitId) {
  const visit = await InsightVisit.findOne({ visitId: String(visitId) }).lean();
  if (!visit) throw new AppError("Visit not found", 404);
  return {
    ...present(visit),
    recordingUrl: visit.recordingUrl ?? null,
    timeline: [...(visit.timeline ?? [])].sort((a, b) => a.at - b.at),
  };
}

const presentIssue = (i) => ({
  id: String(i._id), kind: i.kind, text: i.text, page: i.page, where: i.where, status: i.status,
  count: i.count, visitors: i.visitorCount, first: i.first, last: i.last, lastRequestId: i.lastRequestId,
  devices: i.devices, state: i.state, fixedAt: i.fixedAt ?? null, stack: i.stack,
});

export async function issueList(filters, query) {
  const rows = await InsightIssue.find({
    state: query.state === "fixed" ? "fixed" : "open",
    first: { $lt: filters.range.to },
    last: { $gte: filters.range.from },
    ...(filters.device && { devices: filters.device }),
  }).select("-visitors").sort({ visitorCount: -1, last: -1 }).limit(100).lean();
  return { issues: rows.map(presentIssue) };
}

export async function setIssueState(issueId, state) {
  if (!["open", "fixed"].includes(state)) throw new AppError("Choose open or fixed", 400);
  const issue = await InsightIssue.findByIdAndUpdate(
    idFilter(issueId, "problem"),
    { state, fixedAt: state === "fixed" ? new Date() : null },
    { new: true },
  ).select("-visitors").lean();
  if (!issue) throw new AppError("Problem not found", 404);
  return presentIssue(issue);
}
