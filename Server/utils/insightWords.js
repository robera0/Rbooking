// Plain words for the names used in the counters, for sentences people read.
const PAGES = {
  "/": "the home page", "/event": "the events list", "/events/:eventId": "the event page",
  "/events/:eventId/tickets/:ticketId": "the event page (ticket link)", "/organizers/:organizerId": "an organizer's page",
  "/tickets_home": "My tickets", "/tickets_home/:ticketId": "the ticket page", "/tickets_home/:eventId/:ticketId": "the ticket page",
  "/tickets_home/verify/:userTicketId": "the pay page", "/login": "the sign in page", "/sign_up": "the sign up page",
  "/forgot-password": "the forgot password page", "/reset-password": "the new password page",
  "/google-auth": "the Google sign in page", "/complete-profile": "the complete profile page",
  "/venues": "the venues page", "/contact": "the contact page", "/event_sports": "the sports page",
  "/termsAndConditions": "the terms page", "/account/favorites": "the saved events page", "/account/setting": "the account settings",
  "/club/rsvp": "the clubs page", "/club/rsvp/:clubId": "a club's page", "/admin/events/add": "the organizer's new event page",
  "/other": "another page", "tg:/events": "the events list in the Telegram app", "tg:/event": "the event page in the Telegram app",
  "tg:/pay": "the pay page in the Telegram app", "tg:/tickets": "My tickets in the Telegram app",
  "tg:/ticket": "the ticket page in the Telegram app", "tg:/account": "the account page in the Telegram app",
};
const tidy = (page) => page.replace(/^tg:/, "").replace(/:\w+/g, "").replace(/[/_-]+/g, " ").trim();

export function pageWords(page) {
  if (Object.hasOwn(PAGES, page)) return PAGES[page];
  const name = tidy(String(page ?? "")) || "start";
  if (String(page).startsWith("tg:/")) return `the "${name}" page in the Telegram app`;
  return `the "${name}" page`;
}

const CHANNELS = {
  telegram: "Telegram", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", google: "Google",
  x: "X (Twitter)", whatsapp: "WhatsApp", direct: "Typing the address or a saved link", other: "Other websites",
};
export const channelWords = (name) => (Object.hasOwn(CHANNELS, name) ? CHANNELS[name] : String(name ?? "Unknown"));
