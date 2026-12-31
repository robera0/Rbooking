// The post an organizer shares to a channel or group: its wording, and handing
// it to Telegram as a prepared message.
import { withoutLinks } from "../utils/mapLink.js";
import { isIP } from "node:net";
import { TicketModel } from "../models/ticket.model.js";
import { miniAppLink } from "../utils/telegramConfig.js";
import { botText, escapeHtml, eventTime } from "../utils/telegramText.js";
import { eventStart } from "../utils/eventStart.js";
import { logEvent } from "../utils/logger.js";
import { callTelegram } from "./telegramApi.service.js";

// A photo caption holds 1024 characters. These keep the whole post well inside
// it, so nothing is ever cut after escaping (which could split an entity).
const MAX_NAME = 200;
const MAX_PLACE = 150;
// Half of Telegram's limit, since one emoji counts as two there.
const MAX_TITLE = 128;

const WORDS = {
  en: {
    buy: "Buy ticket",
    get: "Get ticket",
    from: (price) => `From ${price} ETB`,
    noDate: "Date to be announced",
    postponedTbd: "Postponed. New date to be announced",
    postponedTo: (when) => `Postponed. New date: ${when}`,
    event: "Event",
    opens: "Opens in Paysso, here in Telegram",
  },
  am: {
    buy: "ትኬት ይግዙ",
    get: "ትኬት ያግኙ",
    from: (price) => `ከ ${price} ብር ጀምሮ`,
    noDate: "ቀኑ በቅርቡ ይገለጻል",
    postponedTbd: "ተራዝሟል። አዲሱ ቀን በቅርቡ ይገለጻል",
    postponedTo: (when) => `ተራዝሟል። አዲሱ ቀን፦ ${when}`,
    event: "ዝግጅት",
    opens: "እዚሁ ቴሌግራም ላይ በ Paysso ይከፈታል",
  },
};

// Counts whole characters, so an emoji is never cut in half.
const clip = (value, max) => {
  const chars = Array.from(String(value ?? "").replace(/\s+/g, " ").trim());
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("");
};

function dateLine(event, language, words) {
  const { dateTbd, status } = event.dates ?? {};
  const postponed = status?.code === "postponed";
  // While the new date is unknown the stored start is still the old one.
  const when = dateTbd === true ? "" : eventTime(eventStart(event), language);
  if (postponed) return when ? words.postponedTo(when) : words.postponedTbd;
  return when || words.noDate;
}

const placeLine = (event) => {
  const { name, address, city } = event.links?.venues ?? {};
  // A pasted map link is not a place name: the address says it in words.
  const parts = [withoutLinks(name) || withoutLinks(address), withoutLinks(city)].filter(Boolean);
  return clip([...new Set(parts)].join(", "), MAX_PLACE);
};

const cheapest = (filter) => TicketModel.findOne(filter).sort({ price: 1 }).select("price").lean();

/** The lowest price that can still be bought, or null when there is no active ticket type. */
export async function lowestPrice(eventId) {
  const onSale = { eventId, isActive: { $ne: false } };
  const tier = (await cheapest({ ...onSale, availableQuantity: { $not: { $lte: 0 } } })) ?? (await cheapest(onSale));
  return tier ? tier.price : null;
}

// Telegram fetches the picture itself, so it must be reachable from outside.
function publicHttpsUrl(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const host = url.hostname;
  const local = !host.includes(".") || /\.(local|localhost|test|invalid|internal)$/i.test(host);
  return url.protocol === "https:" && !local && !isIP(host) && !url.username && !url.password ? url : null;
}

const CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/;

// A photo result must be a JPEG of at most 5 MB. Cloudinary can make one from
// any upload; other addresses qualify only when they already are JPEGs.
function pictureOf(event) {
  const url = publicHttpsUrl(event.pictures?.[0]);
  if (!url) return null;
  const cloudinary = url.href.match(CLOUDINARY);
  if (cloudinary) return { url: `${cloudinary[1]}f_jpg,q_auto,c_limit,w_1280/${cloudinary[2]}`, jpeg: true };
  return { url: url.href, jpeg: /\.jpe?g$/i.test(url.pathname) };
}

/** Everything the post says, as plain text and as Telegram HTML. */
export function buildPost(event, { price, language }) {
  const words = WORDS[language] ?? WORDS.en;
  const name = clip(event.name, MAX_NAME) || words.event;
  const cost =
    price === null ? "" : price > 0 ? words.from(Number(price).toLocaleString("en-US")) : botText(language).free;
  const priceLine = price === 0 ? cost.charAt(0).toUpperCase() + cost.slice(1) : cost;
  const details = [dateLine(event, language, words), placeLine(event), priceLine].filter(Boolean);
  const link = miniAppLink(`e_${event._id}`);
  return {
    id: `e_${event._id}`,
    name,
    link,
    details,
    text: [name, ...details, "", words.opens].join("\n"),
    html: [`<b>${escapeHtml(name)}</b>`, ...details.map(escapeHtml), "", `<i>${escapeHtml(words.opens)}</i>`].join("\n"),
    button: { text: price === 0 ? words.get : words.buy, url: link },
    picture: pictureOf(event),
  };
}

const keyboard = (post) => ({ inline_keyboard: [[post.button]] });

const photoResult = (post) => ({
  type: "photo",
  id: post.id,
  photo_url: post.picture.url,
  thumbnail_url: post.picture.url,
  title: clip(post.name, MAX_TITLE),
  caption: post.html,
  parse_mode: "HTML",
  reply_markup: keyboard(post),
});

// A text post. A picture that cannot be a photo result is shown as its preview.
const articleResult = (post, picture) => ({
  type: "article",
  id: post.id,
  title: clip(post.name, MAX_TITLE),
  description: post.details.join(", "),
  ...(picture && { thumbnail_url: picture.url }),
  input_message_content: {
    message_text: post.html,
    parse_mode: "HTML",
    link_preview_options: picture
      ? { url: picture.url, prefer_large_media: true, show_above_text: true }
      : { is_disabled: true },
  },
  reply_markup: keyboard(post),
});

const save = (telegramId, result) =>
  callTelegram("savePreparedInlineMessage", {
    user_id: Number(telegramId),
    result,
    allow_user_chats: true,
    allow_group_chats: true,
    allow_channel_chats: true,
  });

/** The prepared message's id, or "" when Telegram did not take it. */
export async function preparePost(telegramId, post) {
  const asPhoto = Boolean(post.picture?.jpeg);
  let answer = await save(telegramId, asPhoto ? photoResult(post) : articleResult(post, post.picture));
  // A 400 may be Telegram rejecting the picture; the words can still go out.
  if (!answer.ok && answer.code === 400 && post.picture) {
    answer = await save(telegramId, articleResult(post, null));
  }
  if (answer.ok) return answer.result.id;
  logEvent("warn", "telegram.share_refused", { code: answer.code });
  return "";
}
