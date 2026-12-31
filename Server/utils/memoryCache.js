// Stands in for Redis on hosting without it (cPanel). It keeps only the public
// event lists, for a few seconds: enough that a busy page does not query the
// database for every visitor. Each server process has its own copy, so nothing
// personal or tied to an order is kept here.
const MAX_SECONDS = 15;
const CACHEABLE = /^paysso:(event:list:|events:featured)/;

export function createMemoryCache({ now = Date.now, maxEntries = 200 } = {}) {
  const entries = new Map();

  const put = (key, value, seconds = MAX_SECONDS) => {
    if (!CACHEABLE.test(key)) return;
    entries.delete(key);
    // A Map keeps insertion order, so the first key is the oldest.
    if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
    entries.set(key, { value, until: now() + Math.min(seconds, MAX_SECONDS) * 1000 });
  };

  const remove = (...keys) => keys.flat().forEach((key) => entries.delete(key));

  const cache = {
    get: async (key) => {
      const entry = entries.get(key);
      if (!entry) return null;
      if (now() < entry.until) return entry.value;
      entries.delete(key);
      return null;
    },
    set: async (key, value) => put(key, value),
    setex: async (key, seconds, value) => put(key, value, seconds),
    expire: async () => 0,
    del: async (...keys) => remove(...keys),
    unlink: async (...keys) => remove(...keys),
    scan: async (_cursor, _match, pattern) => {
      const prefix = pattern.replace(/\*$/, "");
      return ["0", [...entries.keys()].filter((key) => key.startsWith(prefix))];
    },
    smembers: async () => [],
    pipeline: () => {
      const queued = [];
      const chain = {
        set: (...args) => (queued.push(() => cache.set(...args)), chain),
        sadd: () => chain,
        expire: () => chain,
        exec: () => Promise.all(queued.map((run) => run())),
      };
      return chain;
    },
    on: () => cache,
    disconnect: () => entries.clear(),
    quit: async () => entries.clear(),
  };
  return cache;
}
