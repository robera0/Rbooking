// Where a visit came from. Only the referring host and campaign tags are kept.
import { refFromSearch } from "../lib/referral.js";

const UTM = {
  telegram: /^(telegram|tg)$/i, instagram: /^(instagram|ig)$/i, facebook: /^(facebook|fb|meta)$/i,
  tiktok: /^tiktok$/i, google: /^google/i, x: /^(x|twitter)$/i, whatsapp: /^(whatsapp|wa)$/i,
};
const HOSTS = {
  telegram: /(^|\.)(t\.me|telegram\.(org|me))$/,
  instagram: /(^|\.)instagram\.com$/,
  facebook: /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/,
  tiktok: /(^|\.)tiktok\.com$/,
  google: /(^|\.)google\.[a-z.]{2,6}$/,
  x: /^(t\.co|x\.com|(.+\.)?twitter\.com)$/,
  whatsapp: /(^|\.)(whatsapp\.com|wa\.me)$/,
};

const matching = (table, value) => Object.keys(table).find((name) => table[name].test(value));

export function channelOf({ utmSource = "", host = "", surface = "web" }) {
  if (surface === "telegram") return "telegram";
  // The phone app is opened from its icon: no link brought the visit.
  if (surface === "app") return "direct";
  if (utmSource) return matching(UTM, utmSource) ?? "other";
  if (!host) return "direct";
  return matching(HOSTS, host) ?? "other";
}

// A phone number (more than 4 digits), or letters and digits mixed like a code.
const DIGITS = /(?:\p{N}[ ._-]{0,3}){5}/u;
const mixed = (part) => part.length >= 8 && (part.match(/\p{L}{1,50}|\p{N}{1,50}/gu)?.length ?? 0) >= 3;
const personal = (text) => DIGITS.test(text) || /[A-Za-z0-9_]{24}/.test(text) || text.split(/[ ._-]/).some(mixed);

const tag = (value) => {
  const text = String(value ?? "").trim();
  return text.length <= 50 && /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*$/u.test(text) && !personal(text) ? text : "";
};

const hostOf = (address) => {
  try {
    return new URL(address).hostname.toLowerCase();
  } catch {
    return "";
  }
};

export function readSource({ search = "", referrer = "", ownHost = "", ref = "", surface = "web" }) {
  const params = new URLSearchParams(search);
  const host = hostOf(referrer);
  const outside = host === ownHost ? "" : host;
  const utmSource = tag(params.get("utm_source"));
  return {
    channel: channelOf({ utmSource, host: outside, surface }),
    referrer: outside,
    utmSource,
    utmMedium: tag(params.get("utm_medium")),
    utmCampaign: tag(params.get("utm_campaign")),
    ref: tag(refFromSearch(search) || ref),
  };
}
