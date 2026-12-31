// The one place that says whether tickets for an event may still be sold, and
// whether they still get people through the gate.
import { eventHasEnded } from "./eventEnded.js";

const HOUR = 60 * 60 * 1000;
// Events saved before an end time was required: let the whole day in.
const NO_END_HOURS = 24;

export const eventIsCancelled = (event) =>
  event?.status === "cancelled" || event?.dates?.status?.code === "cancelled";

export function salesProblem(event, now = Date.now()) {
  if (!event || event.deletedAt) return "This event is no longer available";
  if (eventIsCancelled(event)) return "This event was cancelled";
  if (event.status === "draft") return "This event is not on sale yet";
  if (eventHasEnded(event, now)) return "This event has already passed";
  return "";
}

const time = (value) => (value ? new Date(value).getTime() : NaN);

// A postponed event with no new date yet has not passed. `graceHours` lets in
// people who arrive as an event runs late.
export function gateProblem(event, now = Date.now(), graceHours = 0) {
  if (!event || event.deletedAt) return "This event is no longer available";
  if (eventIsCancelled(event)) return "This event was cancelled";
  const dates = event.dates;
  if (!dates || dates.dateTbd === true) return "";
  const end = time(dates.end?.dateTime ?? dates.end?.localDate);
  const start = time(dates.start?.dateTime ?? dates.start?.localDate);
  const closes = Number.isNaN(end) ? start + NO_END_HOURS * HOUR : end;
  return now > closes + graceHours * HOUR ? "This event has already passed" : "";
}
