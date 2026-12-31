// User text used inside a database pattern must be matched literally,
// otherwise "(" or "[" makes the query fail.
export const escapeRegex = (value) =>
  String(value ?? "")
    .slice(0, 100)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The same words however they are spaced: "dooms day" and "doomsday". */
export const anySpacing = (value) =>
  [...String(value ?? "").slice(0, 100).replace(/\s+/g, "")].map(escapeRegex).join("\\s*");
