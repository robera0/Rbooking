// User text used inside a database pattern must be matched literally,
// otherwise "(" or "[" makes the query fail.
export const escapeRegex = (value) =>
  String(value ?? "")
    .slice(0, 100)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
