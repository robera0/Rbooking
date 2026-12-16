// Kept on its own so the home page can use it without pulling in the large
// date and styling libraries that other helpers need.
import dayjs from "dayjs";
import { isDateTbd } from "./postponed.js";

const toDate = (side) => {
  if (!side) return null;
  if (side.dateTime) return dayjs(side.dateTime);
  if (side.localDate) return dayjs(`${side.localDate}T${side.localTime || "00:00:00"}`);
  return null;
};

// An event is over once its end has passed. An event with no end time is
// treated as over 8 hours after it starts.
export const isEventPassed8Hours = (event) => {
  if (!event?.dates?.start) return false;
  // Postponed with the new date still to be announced: the old date has
  // passed but the event has not happened, so it must not look finished.
  if (isDateTbd(event)) return false;

  const end = toDate(event.dates.end);
  if (end?.isValid()) return dayjs().isAfter(end);

  const start = toDate(event.dates.start);
  if (!start?.isValid()) return false;
  return dayjs().isAfter(start.add(8, "hour"));
};
