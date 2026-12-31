const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);

const day = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : "";
};

const entry = ({ loc, lastmod }) =>
  `  <url><loc>${escapeXml(loc)}</loc>${day(lastmod) ? `<lastmod>${day(lastmod)}</lastmod>` : ""}</url>`;

export const buildSitemap = (entries) =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(entry),
    "</urlset>",
    "",
  ].join("\n");
