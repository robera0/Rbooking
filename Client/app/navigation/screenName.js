// Visit counting knows the Telegram app's screens; the app's own are counted as
// the closest of those (the server's list is fixed).
const NAMES = { signin: "connect", signup: "connect", delete: "account", details: "organizer", search: "events" };

export const screenName = (route) => `tg:/${NAMES[route.name] ?? route.name}`;
