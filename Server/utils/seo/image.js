// The picture shown when a link is shared: 1200 by 630.
import { DEFAULT_IMAGE } from "./site.js";

const SIZE = { width: 1200, height: 630 };
const CLOUDINARY = /^https?:\/\/res\.cloudinary\.com\/[^/?#]+\/image\/upload\//;
const TRANSFORM = "c_fill,g_auto,w_1200,h_630,q_auto,f_jpg";
// One step of an existing Cloudinary transformation, such as "w_300,c_limit".
const STEP = /^(?:(?:a|ar|b|bo|c|co|d|dpr|e|f|fl|g|h|l|o|q|r|t|w|x|y|z)_[^,/]+,?)+$/;

function resized(url, prefix) {
  const parts = url.slice(prefix.length).split("/");
  const first = parts.findIndex((part) => !STEP.test(part));
  if (first < 0) return "";
  return `${prefix.replace(/^http:/, "https:")}${TRANSFORM}/${parts.slice(first).join("/")}`;
}

const safeHttps = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
};

export function shareImage(pictures) {
  const first = String(pictures?.[0] ?? "").trim();
  const prefix = first.match(CLOUDINARY)?.[0];
  const sized = prefix ? safeHttps(resized(first, prefix) || "x") : "";
  if (sized) return { url: sized, ...SIZE };
  const other = safeHttps(first);
  if (other) return { url: other };
  return { url: DEFAULT_IMAGE, ...SIZE };
}

// The same address the event page asks for (Client/src/lib/imageUrl.js, banner).
const UPLOADED = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/;
const POSTER = "f_auto,q_auto,c_limit,w_1080";

export function posterImage(pictures) {
  const first = String(pictures?.[0] ?? "");
  const parts = first.match(UPLOADED);
  return parts ? `${parts[1]}${POSTER}/${parts[2]}` : "";
}
