// Removes private data from anything the browser sends before it is kept.
// The browser cleans first; this is the second, trusted pass.

const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|preview|monitor|uptime|curl|wget|python-|axios|node-fetch|^node$/i;
export const isBot = (agent) => !agent || BOTS.test(String(agent));

const CONTROL = /[\u0000-\u001f\u007f]+/g;
// Every repeat is bounded and the text is cut first, so hostile input stays cheap.
const MAX_TEXT = 500;
const MAX_STACK = 2000;
const AT_SIGN = /%40/gi;
// The browser quotes what it could not read, which may be a name.
const JSON_QUOTE = /"[^\n]{0,500}is not valid JSON/g;
const EMAIL = /[^\s@<>"']{1,64}@[^\s@<>"']{1,255}/g;
// Five or more digits of any script, however they are spaced: phones and accounts.
const NUMBER = /(?:\+?\p{N}[\s\-().\/,]{0,3}){5,500}/gu;
// Anything long holding a digit (receipts, tickets, ids, tokens), or very long.
const WORDS = /[A-Za-z0-9_+=-]{8,2000}/g;
const code = (word) => (word.length >= 24 || /\d/.test(word) ? "[code]" : word);

// Cuts "?..." and "#..." off anything that looks like an address.
const dropQueries = (text) =>
  text.replace(/[^\s'")]{1,2000}/g, (token) => {
    const slash = token.indexOf("/");
    const cut = slash < 0 ? -1 : token.slice(slash).search(/[?#]/);
    return cut < 0 ? token : token.slice(0, slash + cut);
  });

// This answer to a buyer names the account holder.
const RECEIVER = /(shows the money went to)[\s\S]*/i;
const prepare = (text) => text.replace(RECEIVER, "$1 another account").replace(AT_SIGN, "@").replace(JSON_QUOTE, "[text] is not valid JSON");

const scrub = (text) =>
  text
    .replace(EMAIL, "[email]")
    .replace(NUMBER, "[number] ")
    .replace(WORDS, code)
    .replace(/ {2,500}/g, " ");

const plain = (value) => (typeof value === "string" ? value.slice(0, MAX_TEXT).replace(CONTROL, " ") : "");

export const cleanText = (value, max = 200) => scrub(dropQueries(prepare(plain(value)))).trim().slice(0, max);

// Script file names and line numbers are kept, or a stack would be useless.
const SOURCE_FILE = /(\/(?![\w.-]{0,200}\d{5})[\w.-]{1,200}\.(?:m?js|jsx|tsx?|css))(?:\?[^\s:)]{0,300})?((?::\d{1,10}){0,2})/g;

export function cleanStack(value, max = 1500) {
  if (typeof value !== "string") return "";
  const kept = [];
  const marked = prepare(value.slice(0, MAX_STACK).replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " "))
    .replace(SOURCE_FILE, (_all, file, line) => `\u0001${kept.push(file + line) - 1}\u0001`);
  return scrub(dropQueries(marked))
    .replace(/\u0001(\d{1,4})\u0001/g, (_all, i) => kept[Number(i)] ?? "")
    .trim()
    .slice(0, max);
}

/** An API path with no query and no ids. */
export const cleanWhere = (value) =>
  cleanText(plain(value).split(/[?#]/)[0].replace(/[a-f0-9]{24}/gi, ":id"), 120);

/** Text on a button or a search term, safe to use as part of a counter key. */
export const safeLabel = (value, max = 40) =>
  cleanText(plain(value).replace(/[|$]/g, " "), 400).replace(/ {2,}/g, " ").trim().slice(0, max).trim();

// A phone number (more than 4 digits), or letters and digits mixed like a code.
const DIGITS = /(?:\p{N}[ ._-]{0,3}){5}/u;
const mixed = (part) => part.length >= 8 && (part.match(/\p{L}{1,50}|\p{N}{1,50}/gu)?.length ?? 0) >= 3;
const looksPersonal = (text) =>
  DIGITS.test(text) || /[A-Za-z0-9_]{24}/.test(text) || text.split(/[ ._-]/).some(mixed);

/** Campaign and referral codes: kept as typed unless they look personal. */
export function safeTag(value, max = 50) {
  const text = plain(value).trim();
  if (text.length > max || !/^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*$/u.test(text)) return "";
  return looksPersonal(text) ? "" : text;
}

/** The host of a referring address; the rest of it is never kept. */
export function hostOf(value) {
  const host = plain(value).replace(/^[a-z-]{1,20}:\/\//i, "").split(/[/?#]/)[0].split("@").pop().split(":")[0].toLowerCase();
  return /^[a-z0-9.-]{1,80}$/.test(host) ? host : "";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** pattern.test alone would read ["a"] as "a". */
export const matches = (pattern, value) => typeof value === "string" && pattern.test(value);
export const isUuid = (value) => matches(UUID, value);
