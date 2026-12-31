// Build only: the shared Telegram screens get the app's tg.js and api.js, and
// the phone plugins are read from Mobile/node_modules.
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.dirname(fileURLToPath(import.meta.url));
const TELEGRAM = path.join(APP, "../telegram");
export const MOBILE = path.join(APP, "../../Mobile");

const SWAPS = {
  [path.join(TELEGRAM, "tg.js")]: path.join(APP, "platform.js"),
  [path.join(TELEGRAM, "api.js")]: path.join(APP, "api.js"),
};

const PLUGIN = /^@(capacitor|capacitor-community|aparajita)\//;

/** The app's file for an import of a Telegram-only one, else null. */
export function swapFor(source, importer) {
  if (!importer || !source.startsWith(".")) return null;
  return SWAPS[path.resolve(path.dirname(importer.split("?")[0]), source)] ?? null;
}

export const isPhonePlugin = (source) => PLUGIN.test(source);

export default function appResolve() {
  return {
    name: "paysso-app-resolve",
    enforce: "pre",
    async resolveId(source, importer, options) {
      const swapped = swapFor(source, importer);
      if (swapped) return swapped;
      if (!isPhonePlugin(source)) return null;
      return this.resolve(source, path.join(MOBILE, "package.json"), { ...options, skipSelf: true });
    },
    // The website's page is index.html; the phone app's must be too.
    // After Vite has added the page to the bundle.
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const page = bundle["app.html"];
        if (page) page.fileName = "index.html";
      },
    },
  };
}
