// Stops one anonymous sender from filling the database. Kept in memory, per
// process, and started again each day.
import { dayOf, hourOf } from "../utils/insightRange.js";
import { INSIGHT_LIMITS as L } from "../utils/insightLimits.js";
import { countId } from "./insightMerge.js";

const HOUR_MS = 60 * 60 * 1000;
const fresh = (day) => ({ day, visits: new Set(), addresses: new Map(), keys: new Set(), bytes: 0 });
let today = fresh("");
let warnedAt = -Infinity;

export const resetBudget = () => {
  today = fresh("");
  warnedAt = -Infinity;
};

const warn = (what, now) => {
  if (now.getTime() - warnedAt < HOUR_MS) return;
  warnedAt = now.getTime();
  console.warn(`Insights: the limit on ${what} was reached, dropping the rest quietly`);
};

// null when a visit we have not seen today may not start.
function startVisit({ address, signedIn, now }) {
  if (today.visits.size >= L.newVisitsPerDay) return warn("new visits a day", now);
  if (today.bytes >= L.visitBytesPerDay) return warn("stored bytes a day", now);
  if (signedIn) return true;
  const hour = `${today.day} ${hourOf(now)}`;
  const seen = today.addresses.get(address);
  const n = seen?.hour === hour ? seen.n : 0;
  if (n >= L.anonymousVisitsPerAddressHour) return warn("new visits from one address", now);
  today.addresses.set(address, { hour, n: n + 1 });
  return true;
}

// A visit over the byte budget keeps its numbers but its story grows no further.
function chargeBytes(visit, known, now) {
  const added = known ? { t: visit.timeline, e: visit.events, s: visit.seen } : visit;
  const bytes = JSON.stringify(added).length;
  if (today.bytes + bytes <= L.visitBytesPerDay) {
    today.bytes += bytes;
    return visit;
  }
  today.bytes = L.visitBytesPerDay;
  warn("stored bytes a day", now);
  return known ? { ...visit, timeline: [] } : null;
}

const chargeKeys = (rows, now) =>
  rows.filter((row) => {
    const id = countId(row);
    if (today.keys.has(id)) return true;
    if (today.keys.size >= L.counterKeysPerDay) return warn("new counter names a day", now) ?? false;
    today.keys.add(id);
    return true;
  });

/** The batch as far as today's limits allow it, or null to drop it whole. */
export function admit(parsed, { address, signedIn, now }) {
  const day = dayOf(now);
  if (day > today.day) today = fresh(day);
  const { visitId } = parsed.visit;
  const known = today.visits.has(visitId);
  if (!known && !startVisit({ address, signedIn, now })) return null;
  const visit = chargeBytes(parsed.visit, known, now);
  if (!visit) return null;
  today.visits.add(visitId);
  return { ...parsed, visit, counts: chargeKeys(parsed.counts, now) };
}
