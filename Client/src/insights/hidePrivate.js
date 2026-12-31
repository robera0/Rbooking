// What a screen recording may show. On pages with personal things only our own
// fixed words are kept; names, numbers, photos and codes become stars. So
// something nobody thought of marking is hidden too.
import { isPrivatePage, templatePath } from "./pages.js";

const stars = (text) => text.replace(/\S/g, "*");
const plain = (text) => text.replace(/\s+/g, " ").trim();
const noQuery = (value) => value.split(/[?#]/)[0];

const LINKS = new Set(["href", "xlink:href", "action", "formaction"]);
const PICTURES = new Set(["src", "srcset", "poster", "rr_src", "rr_dataurl", "srcdoc", "data"]);
const READABLE = /^(title|alt|placeholder|value|label|content|download|datetime|cite|aria-.+|data-.+)$/;

/** An address without its search part, and without ids on a private page. */
export function cleanUrl(value, origin) {
  if (typeof value !== "string") return value;
  const base = noQuery(value);
  if (!origin || !base.startsWith(`${origin}/`)) return base;
  const page = templatePath(base.slice(origin.length));
  return isPrivatePage(page) ? `${origin}${page}` : base;
}

// Our own pictures and styles: files of the site, never uploads or codes.
const isSiteFile = (value, origin) => {
  const path = value.startsWith(`${origin}/`) ? value.slice(origin.length) : value;
  return /^\/(?!\/|api\/)[^?#\s]*\.(css|js|svg|png|webp|ico|woff2?)$/i.test(path);
};

export function createHider({ words, strict, origin = "" }) {
  const known = new Set(words.map(plain));
  const text = (value) => (known.has(plain(value)) ? value : stars(value));
  const attribute = (name, value) => {
    if (name === "style") return value.replace(/url\([^)]*\)/gi, "none");
    if (LINKS.has(name)) {
      if (isSiteFile(value, origin)) return value;
      return value.startsWith("/") ? cleanUrl(`${origin}${value}`, origin) : "#";
    }
    if (PICTURES.has(name)) return isSiteFile(value, origin) ? value : "";
    // Yes/no and numbers the styles need, such as aria-expanded.
    if (/^(aria|data)-/.test(name) && /^(true|false|open|closed|active|inactive|)$/.test(value)) return value;
    return READABLE.test(name) ? text(value) : value;
  };
  const marked = (element) => Boolean(element?.closest?.("[data-private]"));
  return {
    text(value, element) {
      if (/^(style|script)$/i.test(element?.tagName ?? "")) return value;
      if (marked(element)) return stars(value);
      return strict() ? text(value) : value;
    },
    attribute(name, value, element) {
      if (typeof value !== "string") return value;
      return strict() || marked(element) ? attribute(name.toLowerCase(), value) : value;
    },
  };
}
