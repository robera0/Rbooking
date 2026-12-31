// Stops made-up values from filling the database: each process accepts only so
// many different new keys a day in each group. The rest become "(other)".

export const OTHER = "(other)";
export const LIMITS = { label: 200, issue: 500, event: 1000 };

let day = "";
let seen = new Map();

export const resetKeyCaps = () => {
  day = "";
  seen = new Map();
};

/** The key itself, or "(other)" when its group is already full today. */
export function capKey(today, group, key, limit = LIMITS.label) {
  if (today > day) {
    day = today;
    seen = new Map();
  }
  const keys = seen.get(group) ?? new Set();
  if (keys.has(key)) return key;
  if (keys.size >= limit) return OTHER;
  seen.set(group, keys.add(key));
  return key;
}
