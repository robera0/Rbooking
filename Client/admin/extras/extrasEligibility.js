// Mirrors the server rule for ordering extras: not deleted, not cancelled or
// archived, and not ended (end time, or start time when there is no end).
export function canOrderExtras(event, now = Date.now()) {
  if (!event || event.deletedAt) return false;
  if (["cancelled", "archived"].includes(event.status)) return false;
  const end = event.dates?.end?.dateTime || event.dates?.start?.dateTime;
  if (!end) return true;
  const time = new Date(end).getTime();
  return Number.isNaN(time) || time >= now;
}
