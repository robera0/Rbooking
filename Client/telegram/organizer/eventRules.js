// What stops a save, in the order the fields appear. The server checks the
// publishing rules again.
import { endBeforeStart, requiredItems, ticketProblems } from "../../src/lib/eventForm.js";
import { filledTickets, ticketPrice } from "./eventModel.js";

const MESSAGES = {
  photo: "Add a photo before publishing",
  name: "Give the event a name",
  start: "Pick a start date and time",
  end: "Set when the event ends",
  venue: "Add the venue",
  ticket: "Add at least one ticket before publishing",
};
const ORDER = ["photo", "name", "start", "end", "venue", "ticket"];

export const needsPayment = (form) =>
  filledTickets(form).some((t) => t.isActive && Number(ticketPrice(t)) > 0);

const asChecked = (t) => ({ name: t.name, price: ticketPrice(t), capacity: t.capacity, sold: t.sold });

const soldProblem = (ticket, message) =>
  message.startsWith("Seats can't be lower") ? { message: "Seats can't be lower than the {count} already sold", values: { count: ticket.sold } } : { message };

const ticketErrors = (form) => {
  const tickets = filledTickets(form);
  return tickets.flatMap((ticket) => {
    const others = tickets.filter((other) => other !== ticket).map(asChecked);
    return Object.entries(ticketProblems(asChecked(ticket), others)).map(([field, message]) => ({
      field: `${field}-${ticket.key}`,
      ...soldProblem(ticket, message),
    }));
  });
};

// Which of the website's required items each kind of save insists on.
const REQUIRED = {
  draft: ["name", "start", "venue"],
  publish: ORDER,
  live: ["name", "start", "venue", "ticket"],
};

const startInPast = (form, now) => Date.parse(`${form.startD}T${form.startT}:00+03:00`) < now;

/** `mode`: "draft", "publish" or "live" (already on sale). */
export function formProblems(form, { mode, payable, legacyNoEnd = false, now = Date.now() }) {
  const active = filledTickets(form).filter((t) => t.isActive);
  const items = requiredItems(
    {
      eventName: form.name,
      venueName: form.venue,
      startD: form.startD,
      startT: form.startT,
      endD: form.endD,
      endT: form.endT,
      pictureCount: form.pictures.length + (form.photo ? 1 : 0),
      ticketCount: active.length,
    },
    { legacyNoEnd, dateTbd: form.dateTbd },
  );
  const missing = items.filter((item) => !item.ok && REQUIRED[mode].includes(item.key)).map((item) => item.key);
  const dates = [];
  if (!missing.includes("end") && !form.dateTbd && endBeforeStart(form)) {
    dates.push({ field: "end", message: "The end must be after the start" });
  }
  if (mode === "publish" && !form.dateTbd && !missing.includes("start") && startInPast(form, now)) {
    dates.push({ field: "start", message: "The start is in the past" });
  }
  const named = missing.map((key) => ({ field: key, message: MESSAGES[key] }));
  const rank = (problem) => ORDER.indexOf(problem.field);
  const fields = [...named, ...dates].sort((a, b) => rank(a) - rank(b));
  const unpaid =
    mode !== "draft" && !payable && needsPayment(form)
      ? [{ field: "payment", message: "Add a payment account before selling paid tickets" }]
      : [];
  return [...fields, ...ticketErrors(form), ...unpaid];
}
