// Ethiopia is three hours ahead of UTC all year.
const OFFSET_MS = 3 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const valid = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

/** A stored start or end as ISO text in Addis time, or "" when unknown. */
export function isoOf(side) {
  const instant = valid(side?.dateTime);
  if (instant) return `${new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 19)}+03:00`;
  const day = String(side?.localDate ?? "");
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !valid(day)) return "";
  const time = String(side?.localTime ?? "").match(/^([01]\d|2[0-3]):([0-5]\d)/);
  return time ? `${day}T${time[1]}:${time[2]}:00+03:00` : day;
}

export function dateLabel(iso) {
  const [year, month, day] = String(iso).slice(0, 10).split("-").map(Number);
  return year ? `${day} ${MONTHS[month - 1]} ${year}` : "";
}
