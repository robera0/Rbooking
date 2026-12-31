// Report answers are reused for a minute, so a refreshed page costs nothing.
const FRESH_MS = 60_000;
const MAX = 200;
let cache = new Map();

export const clearReportCache = () => {
  cache = new Map();
};

export async function cached(key, work) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.value;
  const value = await work();
  if (cache.size >= MAX) clearReportCache();
  cache.set(key, { at: Date.now(), value });
  return value;
}
