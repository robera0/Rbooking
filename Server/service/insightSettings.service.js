// Whether tracking is on, whether to ask first, and screen recordings.
import mongoose from "mongoose";
import { PlatformSetting } from "../models/platformSetting.model.js";
import { InsightVisit, VISIT_KEEP_DAYS } from "../models/insightVisit.model.js";
import { recordAudit } from "./audit.service.js";
import AppError from "../errors/AppError.js";

export const HOSTS = ["https://eu.i.posthog.com", "https://us.i.posthog.com"];
const KEY = /^phc_[A-Za-z0-9]{20,80}$/;
const DEFAULTS = {
  // Shorter than the longest allowed, so a small database plan does not fill up.
  on: true, ask: false, keepVisits: 90,
  recordings: { on: false, key: "", host: HOSTS[0] },
};
const FRESH_MS = 30_000;
// How long the last answer is trusted once the database stops answering.
const USABLE_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
let cache = null;
let complainedAt = 0;

export const forgetInsightSettings = () => {
  cache = null;
};

const resolve = (stored = {}) => ({ ...DEFAULTS, ...stored, recordings: { ...DEFAULTS.recordings, ...stored.recordings } });

async function readStored() {
  if (mongoose.connection.readyState !== 1) throw new Error("the database is not connected");
  const doc = await PlatformSetting.findOne({ key: "platform" }).select("insights").lean();
  cache = { at: Date.now(), value: resolve(doc?.insights) };
  return cache.value;
}

/** Never throws. Not knowing what was chosen means tracking is off. */
export async function getInsightSettings() {
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.value;
  try {
    return await readStored();
  } catch (error) {
    if (Date.now() - complainedAt > 60_000) {
      complainedAt = Date.now();
      console.error("Could not read Insights settings:", error.message);
    }
    return cache && Date.now() - cache.at < USABLE_MS ? cache.value : resolve({ on: false });
  }
}

/** What the website may know. The key is a public browser key. */
export async function publicInsightSettings() {
  const { on, ask, recordings } = await getInsightSettings();
  const record = on && recordings.on && recordings.key;
  return { on, ask, recordings: record ? { key: recordings.key, host: recordings.host } : null };
}

const isBool = (value) => typeof value === "boolean";

const applyRecordings = (current, change) => {
  if (change === undefined) return current;
  if (!change || typeof change !== "object") throw new AppError("Check the recording settings", 400);
  const next = {
    on: change.on ?? current.on,
    key: change.key ?? current.key,
    host: change.host ?? current.host,
  };
  if (!isBool(next.on)) throw new AppError("Recordings must be on or off", 400);
  if (next.key !== "" && !KEY.test(next.key)) throw new AppError("The PostHog key starts with phc_", 400);
  if (!HOSTS.includes(next.host)) throw new AppError("Choose the EU or US PostHog address", 400);
  if (next.on && !next.key) throw new AppError("Add the PostHog key before turning recordings on", 400);
  return next;
};

export function validateInsightSettings(current, body = {}) {
  const known = ["on", "ask", "keepVisits", "recordings"].filter((k) => body?.[k] !== undefined);
  if (!known.length) throw new AppError("Nothing to change", 400);
  for (const flag of ["on", "ask"]) {
    if (body[flag] !== undefined && !isBool(body[flag])) throw new AppError(`"${flag}" must be on or off`, 400);
  }
  const days = body.keepVisits ?? current.keepVisits;
  if (!Number.isInteger(days) || days < 30 || days > VISIT_KEEP_DAYS) {
    throw new AppError(`Visits can be kept 30 to ${VISIT_KEEP_DAYS} days`, 400);
  }
  return {
    on: body.on ?? current.on,
    ask: body.ask ?? current.ask,
    keepVisits: days,
    recordings: applyRecordings(current.recordings, body.recordings),
  };
}

export async function saveInsightSettings(req, body) {
  forgetInsightSettings();
  // Never save on top of a guess.
  const before = await readStored();
  const after = validateInsightSettings(before, body);
  await PlatformSetting.findOneAndUpdate(
    { key: "platform" },
    { $set: { insights: after, updatedBy: req.user?.id || null }, $setOnInsert: { key: "platform" } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  forgetInsightSettings();
  await recordAudit({
    req, action: "insights.settings", entityType: "settings", entityId: "platform",
    message: "Insights settings updated", before, after,
  });
  return after;
}

/** For a shorter keep time than the database's own expiry. */
export async function purgeOldVisits(now = Date.now()) {
  const { keepVisits } = await getInsightSettings();
  if (keepVisits >= VISIT_KEEP_DAYS) return;
  await InsightVisit.deleteMany({ startedAt: { $lt: new Date(now - keepVisits * DAY_MS) } });
}

/** Now and once a day, whether or not tracking is on. */
export function startVisitPurge() {
  const run = () => purgeOldVisits().catch((error) => console.error("Could not remove old visits:", error.message));
  run();
  return setInterval(run, DAY_MS).unref();
}
