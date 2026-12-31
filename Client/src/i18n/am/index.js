// Amharic text, one file per area. The key is the English text on screen.
import account from "./account.js";
import app from "./app.js";
import auth from "./auth.js";
import checkout from "./checkout.js";
import club from "./club.js";
import common from "./common.js";
import discover from "./discover.js";
import event from "./event.js";
import insights from "./insights.js";
import seo from "./seo.js";
import telegram from "./telegram.js";
import telegramOrganizer from "./telegramOrganizer.js";
import tickets from "./tickets.js";

export const sections = {
  "Menus and general": common,
  "Discover, events and saved": discover,
  "Event page": event,
  "Buying a ticket": checkout,
  "My tickets": tickets,
  "Log in and sign up": auth,
  "Profile and settings": account,
  "Club reservations": club,
  "Visit counting": insights,
  "Page titles": seo,
  "Telegram mini app": { ...telegram, ...telegramOrganizer },
  "Phone app": app,
};

export default Object.assign({}, ...Object.values(sections));
