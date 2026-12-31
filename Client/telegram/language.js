// The website's translations are read from this setting (src/i18n).
export function applyLanguage(language) {
  try {
    window.localStorage.setItem("paysso-language", language === "am" ? "am" : "en");
  } catch {
    // No storage: the app stays in English.
  }
  document.documentElement.lang = language === "am" ? "am" : "en";
}
