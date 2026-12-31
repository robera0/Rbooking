// A club "night" is the date it starts on. In Addis Ababa (UTC+3) the night of
// the 10th is still running in the small hours of the 11th.
const HOUR = 3600e3;
const ADDIS = 3 * HOUR;
const NIGHT_ENDS = 8 * HOUR;
export const BOOK_AHEAD_DAYS = 60;

export const tonight = (now = Date.now()) => new Date(now + ADDIS - NIGHT_ENDS).toISOString().slice(0, 10);

export function nightProblem(night, club, now = Date.now()) {
  if (typeof night !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(night)) return "Choose a date";
  const at = new Date(`${night}T12:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== night) return "Choose a date";
  const today = tonight(now);
  if (night < today) return "That night has passed";
  const last = new Date(Date.parse(`${today}T12:00:00Z`) + BOOK_AHEAD_DAYS * 24 * HOUR).toISOString().slice(0, 10);
  if (night > last) return `You can book up to ${BOOK_AHEAD_DAYS} days ahead`;
  const hours = club?.openingHours?.find((h) => h.day === at.getUTCDay());
  return hours && hours.isOpen === false ? "The club is closed that day" : "";
}
