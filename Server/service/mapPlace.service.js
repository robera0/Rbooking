// Finds the place behind a pasted Google Maps link. Browsers may not follow the
// short links themselves, so the server does, and remembers the answer.
import { mapUrl, placeFromMapUrl } from "../utils/mapLink.js";
import { logEvent } from "../utils/logger.js";

const MAX_REDIRECTS = 4;
const WAIT_MS = 5000;
const KEEP_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const MAX_KEPT = 500;

// Redirects are read, never followed blindly: each next address is checked.
const ask = async (url) => {
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(WAIT_MS) });
  await response.body?.cancel();
  return response;
};

export function createMapPlaces({ get = ask, now = Date.now } = {}) {
  const kept = new Map();

  const follow = async (link) => {
    let url = mapUrl(link);
    for (let round = 0; url; round += 1) {
      const place = placeFromMapUrl(url);
      if (place || round === MAX_REDIRECTS) return place;
      const location = (await get(url)).headers.get("location");
      url = location && mapUrl(location, url);
    }
    return null;
  };

  const look = async (link) => {
    try {
      // One slow moment on the network is common, so it gets a second try.
      return await follow(link).catch(() => follow(link));
    } catch (error) {
      logEvent("warn", "map.link.failed", { reason: error.message });
      return null;
    }
  };

  const find = (link) => {
    const known = kept.get(link);
    if (known && now() < known.until) return known.place;
    kept.delete(link);
    // A Map keeps insertion order, so the first key is the oldest.
    if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value);
    const place = look(link).then((found) => {
      kept.set(link, { place, until: now() + (found ? KEEP_MS : RETRY_MS) });
      return found;
    });
    // Everyone who asks meanwhile waits for the same answer.
    kept.set(link, { place, until: now() + RETRY_MS });
    return place;
  };

  return { find };
}

export const mapPlaces = createMapPlaces();
