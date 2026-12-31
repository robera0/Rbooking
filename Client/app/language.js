// The language chosen before, else the phone's.
import { applyLanguage } from "../telegram/language.js";

const stored = () => {
  try {
    return window.localStorage.getItem("paysso-language");
  } catch {
    return null;
  }
};

export function initialLanguage() {
  const language = stored() ?? (navigator.language?.startsWith("am") ? "am" : "en");
  applyLanguage(language);
  return language;
}
