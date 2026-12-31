// Collects batches in memory and writes them together, every 10 seconds or
// sooner when much is waiting. Losing some on a crash is acceptable; slowing
// the site or growing without limit is not.
import { writeAll } from "./insightWrites.service.js";
import { withoutForgotten } from "./insightForgotten.service.js";
import { INSIGHT_LIMITS } from "../utils/insightLimits.js";
import { countId, issueId, mapId, mergeCount, mergeIssue, mergeMap, mergeRows, mergeVisit } from "./insightMerge.js";

const FLUSH_MS = 10_000;
const FLUSH_AT = 500;
export const MAX_WAITING = 10_000;

const KINDS = ["visits", "counts", "maps", "issues"];
// Dropped in this order: maps are the largest and the least important.
const DROP_ORDER = ["maps", "counts", "issues", "visits"];
const empty = () => ({ visits: new Map(), counts: new Map(), maps: new Map(), issues: new Map(), changes: 0, bytes: 0 });
let waiting = empty();
let writing = Promise.resolve();
let timer = null;
let lastComplaint = 0;

const rowsWaiting = (state) => KINDS.reduce((sum, kind) => sum + state[kind].size, 0);
const sizeOf = (row) => JSON.stringify(row).length;

// Drops the oldest rows until both the number and the size fit again.
const trim = (state, max, maxBytes) => {
  if (rowsWaiting(state) <= max && state.bytes <= maxBytes) return state;
  const sizes = Object.fromEntries(KINDS.map((kind) => [kind, [...state[kind].values()].map(sizeOf)]));
  let rows = rowsWaiting(state);
  let bytes = KINDS.flatMap((kind) => sizes[kind]).reduce((sum, n) => sum + n, 0);
  // A little extra room, so this is not measured again at the very next batch.
  const target = bytes > maxBytes ? maxBytes * 0.9 : maxBytes;
  const kept = DROP_ORDER.map((kind) => {
    let drop = 0;
    for (; drop < state[kind].size && (rows > max || bytes > target); drop += 1) {
      rows -= 1;
      bytes -= sizes[kind][drop];
    }
    return [kind, new Map([...state[kind]].slice(drop))];
  });
  return { ...state, ...Object.fromEntries(kept), bytes };
};

const complain = (error) => {
  if (Date.now() - lastComplaint < 60_000) return;
  lastComplaint = Date.now();
  console.error("Insights could not be saved:", error.message);
};

/** Writes what is waiting. Never throws. */
export function flush() {
  writing = writing.then(async () => {
    if (!waiting.changes) return;
    const batch = waiting;
    waiting = empty();
    const rows = Object.fromEntries(KINDS.map((k) => [k, [...batch[k].values()]]));
    try {
      await writeAll({ ...rows, visits: await withoutForgotten(rows.visits) });
    } catch (error) {
      complain(error);
    }
  });
  return writing;
}

export function addToBuffer({ visit, counts, maps, issues }, { max = MAX_WAITING, maxBytes = INSIGHT_LIMITS.bufferBytes } = {}) {
  const bytes = waiting.bytes + sizeOf([visit, counts, maps, issues]);
  const changes = waiting.changes + 1 + counts.length + maps.length + issues.length;
  waiting = trim({
    visits: mergeRows(waiting.visits, [visit], (v) => v.visitId, mergeVisit),
    counts: mergeRows(waiting.counts, counts, countId, mergeCount),
    maps: mergeRows(waiting.maps, maps, mapId, mergeMap),
    issues: mergeRows(waiting.issues, issues, issueId, mergeIssue),
    changes,
    bytes,
  }, max, maxBytes);
  timer ??= setInterval(flush, FLUSH_MS).unref();
  if (changes >= FLUSH_AT) flush();
}

export const waitingBytes = () => waiting.bytes;
export const waitingSizes = () =>
  ({ visits: waiting.visits.size, counts: waiting.counts.size, maps: waiting.maps.size, issues: waiting.issues.size });

/** Drops what is waiting about one visitor, after anything being written. */
export async function dropVisitor(visitorId) {
  await writing;
  waiting = { ...waiting, visits: new Map([...waiting.visits].filter(([, v]) => v.visitorId !== visitorId)) };
}

export const resetBuffer = () => {
  waiting = empty();
};
