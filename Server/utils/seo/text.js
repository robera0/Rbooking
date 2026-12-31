// Wording helpers. Organizers type free text, so private details are removed
// before any of it reaches a search engine.
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]+/g;
const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
const LINK = /(?:https?:\/\/|www\.|t\.me\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)\S+/gi;
// Phone numbers (with + or Ethiopia's 09, 07 and 251) and account numbers.
// Narrow on purpose, so a date followed by a time is left alone.
const PHONE = /(?:\+\d(?:[ \-.()]{0,2}\d){7,14}|(?<!\d)(?:251|0)[ \-.()]{0,2}[79](?:[ \-.()]{0,2}\d){8})/g;
const ACCOUNT = /\d{9,}|(?<!\d)\d{4}(?:[ \-]\d{4}){2,}/g;
const TITLE_MAX = 65;
const SUFFIX = " | Paysso";

export const cleanLine = (value) => String(value ?? "").replace(CONTROL, " ").replace(/\s+/g, " ").trim();

export const scrubPrivate = (value) =>
  cleanLine(cleanLine(value).replace(LINK, " ").replace(EMAIL, " ").replace(PHONE, " ").replace(ACCOUNT, " "));

// Counts whole characters, so no letter is ever cut in half.
export function truncate(value, max) {
  const characters = [...String(value)];
  if (characters.length <= max) return characters.join("");
  const room = characters.slice(0, max).join("");
  const space = room.lastIndexOf(" ");
  const kept = space > 0 ? room.slice(0, space) : characters.slice(0, max - 1).join("");
  return `${kept.replace(/[\s,;:.-]+$/, "")}…`;
}

const fits = (text) => [...text].length <= TITLE_MAX;

export const pageTitle = (text) => `${truncate(text, TITLE_MAX - SUFFIX.length)}${SUFFIX}`;

/** "Name, date, place | Paysso", dropping the place and then shortening the name. */
export function eventTitle(name, date, venue) {
  const full = `${[name, date, venue].filter(Boolean).join(", ")}${SUFFIX}`;
  if (fits(full)) return full;
  const tail = `${date ? `, ${date}` : ""}${SUFFIX}`;
  return `${truncate(name, TITLE_MAX - [...tail].length)}${tail}`;
}
