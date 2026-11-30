// True once the event is over: its end time, or its start time when there is
// no end. A missing or unreadable date never counts as ended.
export function isEventEnded(event, now = Date.now()) {
  // A postponed event with no new date yet still holds its old start date.
  if (event?.dates?.dateTbd === true) return false;
  const end = event?.dates?.end?.dateTime || event?.dates?.start?.dateTime;
  if (!end) return false;
  const time = new Date(end).getTime();
  return !Number.isNaN(time) && time < now;
}

// Mirrors the server rule for ordering extras: not deleted, not cancelled or
// archived, and not ended.
export function canOrderExtras(event, now = Date.now()) {
  if (!event || event.deletedAt) return false;
  if (["cancelled", "archived"].includes(event.status)) return false;
  return !isEventEnded(event, now);
}
