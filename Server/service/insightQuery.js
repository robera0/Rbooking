// What every report shares: the filters, the matches and the arithmetic.
import { insightRange } from "../utils/insightRange.js";
import { DEVICE_TYPES, SURFACES } from "../utils/insightNames.js";

export function readFilters(query = {}, now = new Date()) {
  return {
    range: insightRange(query, now),
    surface: SURFACES.includes(query.surface) ? query.surface : undefined,
    device: DEVICE_TYPES.includes(query.device) ? query.device : undefined,
  };
}

export const isFiltered = ({ surface, device }) => Boolean(surface || device);

export const visitMatch = ({ range, surface, device }) => ({
  startedAt: { $gte: range.from, $lt: range.to },
  ...(surface && { surface }),
  ...(device && { "device.type": device }),
});

/** For counters and maps, which are kept by day. */
export const dayMatch = ({ range, surface, device }, more = {}) => ({
  day: { $gte: range.fromDay, $lte: range.toDay },
  ...(surface && { surface }),
  ...(device && { device }),
  ...more,
});

export const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
export const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
export const percent = (part, whole) => (whole > 0 ? round1((part / whole) * 100) : 0);
export const average = (total, n) => (n > 0 ? Math.round(total / n) : 0);
export const byKey = (rows, field = "_id") => new Map(rows.map((row) => [String(row[field]), row]));
