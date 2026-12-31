// When an event starts. Older events hold only a local day and time, which are
// Addis Ababa time.
export function eventStart(event) {
  const start = event?.dates?.start;
  const value = start?.dateTime ?? (start?.localDate ? `${start.localDate}T${start.localTime || "00:00:00"}+03:00` : null);
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}
