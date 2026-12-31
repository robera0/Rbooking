// First pass at removing private data, in the browser. The server cleans again.

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

// Every repeat is bounded and text is cut first, so odd input stays cheap.
// No lookbehind: Safari 15 cannot read it.
const AT_SIGN = /%40/gi;
const JSON_QUOTE = /"[^\n]{0,500}is not valid JSON/g;
const EMAIL = /[^\s@<>"']{1,64}@[^\s@<>"']{1,255}/g;
// Five or more digits of any script, however they are spaced: phones, accounts, receipts.
const NUMBER = /(?:\+?\p{N}[\s\-().\/,]{0,3}){5,500}/gu;
// Long words and codes: tokens, ids, ticket and receipt codes.
const WORDS = /[A-Za-z0-9_+=-]{8,3000}/g;
const code = (text) => (text.length >= 24 || /\d/.test(text) ? "[code]" : text);
// Script file names and line numbers are kept, or a stack would be useless.
const SOURCE_FILE = /(\/(?![\w.-]{0,200}\d{5})[\w.-]{1,200}\.(?:m?js|jsx|tsx?|css))(?:\?[^\s:)]{0,300})?((?::\d{1,10}){0,2})/g;
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const WORD = /^[A-Za-z0-9_-]{1,40}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const squeeze = (text) => String(text ?? "").replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
// This answer to a buyer names the account holder.
const RECEIVER = /(shows the money went to)[\s\S]*/i;
const prepare = (text) => text.replace(RECEIVER, "$1 another account").replace(AT_SIGN, "@").replace(JSON_QUOTE, "[text] is not valid JSON");
const scrub = (text) => text.replace(EMAIL, "[email]").replace(NUMBER, "[number] ").replace(WORDS, code);
const isPersonal = (text) =>
  text.includes("@") || text.search(NUMBER) >= 0 || (text.match(WORDS) ?? []).some((w) => code(w) !== w);

// Cuts "?..." and "#..." off anything that looks like an address.
const dropQueries = (text) =>
  text.replace(/[^\s'")]{1,2000}/g, (token) => {
    const slash = token.indexOf("/");
    const cut = slash < 0 ? -1 : token.slice(slash).search(/[?#]/);
    return cut < 0 ? token : token.slice(0, slash + cut);
  });

/** A button or link name. Anything that looks personal drops the whole label. */
export function cleanLabel(text, max = 40) {
  const value = squeeze(prepare(String(text ?? "").slice(0, 400)).replace(/[|$]/g, " "));
  return isPersonal(value) ? "" : value.slice(0, max).trim();
}

export function cleanTerm(text) {
  const term = cleanLabel(text).toLowerCase();
  return term.length >= 2 ? term : "";
}

/** For error text: the words stay, the private parts go. */
export const scrubText = (text, max = 200) =>
  squeeze(scrub(dropQueries(prepare(String(text ?? "").slice(0, 500))))).slice(0, max).trim();

/** The same for a stack, keeping its lines and file positions. */
export function cleanStack(value, max = 1500) {
  const kept = [];
  const marked = prepare(String(value ?? "").slice(0, 2000).replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " "))
    .replace(SOURCE_FILE, (_all, file, line) => `\u0001${kept.push(file + line) - 1}\u0001`);
  return scrub(dropQueries(marked))
    .replace(/\u0001(\d{1,4})\u0001/g, (_all, i) => kept[Number(i)] ?? "")
    .trim()
    .slice(0, max);
}

/** An API path with no host, query or ids. */
export const cleanWhere = (url) =>
  String(url ?? "")
    .replace(/^[a-z]+:\/\/[^/]+/i, "")
    .split(/[?#]/)[0]
    .replace(/[a-f0-9]{24}/gi, ":id")
    .slice(0, 120);

export const fieldName = (name) => (NAME.test(name ?? "") && !/\d{5}/.test(name) ? name : "");

const word = (value) => (WORD.test(String(value ?? "")) && !/\d{5}/.test(value) ? String(value) : "");
const id = (value) => (typeof value === "string" && OBJECT_ID.test(value) ? value : "");
const DETAIL = {
  eventId: id, orderId: id, reason: word, method: word, step: word, how: word, to: word,
  name: cleanLabel,
  term: cleanTerm,
  results: (value) => (Number.isFinite(value) ? Math.max(0, Math.round(value)) : ""),
};

export const cleanDetails = (details) =>
  Object.fromEntries(
    Object.entries(details ?? {})
      .filter(([key]) => has(DETAIL, key))
      .map(([key, value]) => [key, DETAIL[key](value)])
      .filter(([, value]) => value !== ""),
  );
