// Who must not be stored again. The database is shared by all processes; the
// memory copy answers the common case without asking it.
import { InsightForgotten } from "../models/insightForgotten.model.js";

const KEEP_MS = 10 * 60 * 1000;
const MAX = 10_000;
let recent = new Map();

export const resetForgotten = () => {
  recent = new Map();
};

const remember = (visitorId) => {
  recent.delete(visitorId);
  recent.set(visitorId, Date.now() + KEEP_MS);
  if (recent.size > MAX) recent.delete(recent.keys().next().value);
};

export const isForgottenHere = (visitorId) => (recent.get(visitorId) ?? 0) > Date.now();

export async function markForgotten(visitorId) {
  remember(visitorId);
  await InsightForgotten.updateOne({ _id: visitorId }, { $set: { at: new Date() } }, { upsert: true });
}

/** The visits whose visitor has not asked to be forgotten. One query. */
export async function withoutForgotten(visits) {
  if (!visits.length) return visits;
  const ids = [...new Set(visits.map((v) => v.visitorId))];
  const rows = await InsightForgotten.find({ _id: { $in: ids } }).lean();
  rows.forEach((row) => remember(row._id));
  const gone = new Set(rows.map((row) => row._id));
  return visits.filter((v) => !gone.has(v.visitorId));
}
