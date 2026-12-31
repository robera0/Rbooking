// What the bot says, in English and Amharic.
const TEXT = {
  en: {
    confirmed: ({ event, count, when }) => `Your ticket is confirmed. You have ${count} for <b>${event}</b>.${when ? `\n${when}` : ""}`,
    cancelled: ({ event }) => `<b>${event}</b> was cancelled, so your ticket can no longer be used. Please contact the organizer about a refund.`,
    postponed: ({ event, when }) =>
      when
        ? `<b>${event}</b> has moved to ${when}. Your ticket still works.`
        : `<b>${event}</b> is postponed. The new date is to be announced. Your ticket still works.`,
    reminder: ({ event, when }) => `Reminder: <b>${event}</b> is on ${when}. Have your ticket ready at the door.`,
    sold: ({ event, count, tier, amount }) => `Sold: ${count} × ${tier} for <b>${event}</b>, ${amount}.`,
    approved: () => "Paysso approved your organizer account. Open your draft event and publish it.",
    refused: ({ reason }) => `Paysso did not approve your organizer account.${reason ? `\nReason: ${reason}` : ""}`,
    organizer: "Open my events",
    free: "free",
    birr: (value) => `${value} Birr`,
    tickets: "Show my tickets",
    open: "Open Paysso",
    welcome: "Welcome to Paysso. Find an event, get your ticket and keep it here in Telegram.",
    phoneSaved: "Thank you, your number is saved.",
  },
  am: {
    confirmed: ({ event, count, when }) => `ትኬትዎ ተረጋግጧል። ለ <b>${event}</b> ${count} ትኬት አለዎት።${when ? `\n${when}` : ""}`,
    cancelled: ({ event }) => `<b>${event}</b> ተሰርዟል፤ ስለዚህ ትኬትዎ ከአሁን በኋላ አይሠራም። ገንዘብዎን ለማስመለስ አዘጋጁን ያነጋግሩ።`,
    postponed: ({ event, when }) =>
      when
        ? `<b>${event}</b> ወደ ${when} ተዛውሯል። ትኬትዎ አሁንም ይሠራል።`
        : `<b>${event}</b> ተራዝሟል። አዲሱ ቀን በቅርቡ ይገለጻል። ትኬትዎ አሁንም ይሠራል።`,
    reminder: ({ event, when }) => `ማስታወሻ፦ <b>${event}</b> ${when} ነው። ትኬትዎን በር ላይ ያዘጋጁ።`,
    sold: ({ event, count, tier, amount }) => `ተሸጧል፦ ለ <b>${event}</b> ${count} × ${tier}፣ ${amount}።`,
    approved: () => "Paysso የአዘጋጅ መለያዎን አጽድቋል። ረቂቅ ዝግጅትዎን ከፍተው ያትሙት።",
    refused: ({ reason }) => `Paysso የአዘጋጅ መለያዎን አላጸደቀም።${reason ? `\nምክንያት፦ ${reason}` : ""}`,
    organizer: "ዝግጅቶቼን ክፈት",
    free: "ነፃ",
    birr: (value) => `${value} ብር`,
    tickets: "ትኬቶቼን አሳይ",
    open: "Paysso ክፈት",
    welcome: "ወደ Paysso እንኳን ደህና መጡ። ዝግጅት ይፈልጉ፣ ትኬትዎን ያግኙ እና እዚሁ ቴሌግራም ላይ ያስቀምጡት።",
    phoneSaved: "እናመሰግናለን፣ ቁጥርዎ ተቀምጧል።",
  },
};

export const botText = (language) => TEXT[language] ?? TEXT.en;

export const escapeHtml = (value) => String(value ?? "").replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** "Sat, Jan 9, 7:00 PM" in Addis time, or "" when the date is not set. */
export function eventTime(value, language) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(language === "am" ? "am-ET" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Addis_Ababa",
  }).format(date);
}

/** { text, button } for one queued message. `button` is null when there is none. */
export function renderMessage(kind, language, payload = {}) {
  const words = botText(language);
  const text = words[kind]({
    reason: escapeHtml(payload.reason),
    event: escapeHtml(payload.eventName),
    tier: escapeHtml(payload.tierName),
    count: payload.quantity,
    when: eventTime(payload.start, language),
    amount: payload.amount > 0 ? words.birr(Number(payload.amount).toLocaleString("en-US")) : words.free,
  });
  if (kind === "approved" || kind === "refused") {
    return { text, button: { label: words.organizer, startParam: "organizer" } };
  }
  return { text, button: kind === "sold" ? null : { label: words.tickets, startParam: "tickets" } };
}
