import { eventPath } from "../../src/lib/eventLink.js";

// Where the app opens, from the `startapp` value of the link that was tapped.
const EVENT = /^e_([a-f0-9]{24})$/i;

export function routeFromStartParam(startParam) {
  const event = String(startParam ?? "").match(EVENT);
  if (event) return { name: "event", eventId: event[1] };
  if (startParam === "tickets") return { name: "tickets" };
  // The button of a message to an organizer.
  if (startParam === "organizer") return { name: "orgEvents" };
  return { name: "events" };
}

/**
 * The link that opens an event in the mini app. The server says how it starts;
 * without that, the event's page on the website is the next best thing.
 */
export const eventAppLink = (event, linkStart, siteUrl) =>
  linkStart ? `${linkStart}${event._id}` : `${siteUrl}${eventPath(event)}`;

/** What was asked for: by the t.me link, or by a button in the bot's own chat. */
export const startParamOf = (session, search) => session.startParam || new URLSearchParams(search).get("open") || "";

export const TABS = ["events", "tickets", "account"];
export const ORGANIZER_TABS = ["orgEvents", "scan", "account"];

/** The screens a tab bar leads to: going to one starts over from it. */
export const isRoot = (name) => TABS.includes(name) || ORGANIZER_TABS.includes(name);

/** The screens behind a route, so "back" from a linked event shows the list. */
export const backStack = (route) => (isRoot(route.name) ? [route] : [{ name: "events" }, route]);
