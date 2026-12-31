// Language of the customer pages. Switching reloads the page, so plain calls to
// tx() work everywhere, including constants defined outside components.
import am from "./am/index.js";
import { translate } from "./translate.js";

const STORAGE_KEY = "paysso-language";
// Organizer and admin screens stay in English.
const ENGLISH_ONLY = /^\/(admin|superadmin)(\/|$)/;

const stored = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "am" ? "am" : "en";
  } catch {
    // No storage (private mode, tests): English.
    return "en";
  }
};

export const getLanguage = () =>
  typeof window === "undefined" || ENGLISH_ONLY.test(window.location?.pathname || "")
    ? "en"
    : stored();

export const setLanguage = (language) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, language === "am" ? "am" : "en");
  } catch {
    return;
  }
  window.location.reload();
};

export const tx = (english, values) =>
  translate(getLanguage(), english, am, values);

export const dateLocale = () => (getLanguage() === "am" ? "am-ET" : "en-US");

// moment has no Amharic, so Amharic dates go through the browser's formatter
// (same Gregorian calendar). English keeps moment's exact output.
export const formatDate = (value, pattern) => {
  if (getLanguage() !== "am" || !value.isValid()) return value.format(pattern);
  const options = {};
  if (pattern.includes("ddd")) options.weekday = pattern.includes("dddd") ? "long" : "short";
  if (pattern.includes("MMM")) options.month = pattern.includes("MMMM") ? "long" : "short";
  if (pattern.includes("D")) options.day = "numeric";
  if (pattern.includes("Y")) options.year = "numeric";
  if (pattern.includes("h:mm")) Object.assign(options, { hour: "numeric", minute: "2-digit" });
  return new Intl.DateTimeFormat("am-ET", options).format(value.toDate());
};
