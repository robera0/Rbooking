const HOUR = 60 * 60 * 1000;

const time = (value) => {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Same rule the website uses: over once the end time has passed, or 8 hours
 * after the start when there is no end. A date still to be announced is not over.
 */
export function eventHasEnded(event, now = Date.now()) {
  const dates = event?.dates;
  if (!dates || dates.dateTbd === true) return false;
  const end = time(dates.end?.dateTime) ?? time(dates.end?.localDate);
  if (end !== null) return now > end;
  const start = time(dates.start?.dateTime) ?? time(dates.start?.localDate);
  return start !== null && now > start + 8 * HOUR;
}
