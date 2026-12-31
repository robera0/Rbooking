// What the bot does with what Telegram sends: /start, a shared phone number,
// and being blocked or allowed to write.
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { callTelegram } from "./telegramApi.service.js";
import { botText } from "../utils/telegramText.js";
import { openAppButton } from "../utils/telegramConfig.js";
import { normalizeEthiopianPhone } from "../utils/phone.js";

const GONE = ["kicked", "left"];

const setAccount = (telegramId, changes) => TelegramAccount.updateOne({ telegramId }, { $set: changes });

const languageFor = async (from) => {
  const account = await TelegramAccount.findOne({ telegramId: String(from.id) }).select("language").lean();
  return account?.language ?? (String(from.language_code ?? "").startsWith("am") ? "am" : "en");
};

async function savePhone({ from, contact }) {
  // Only your own number: a forwarded contact card belongs to someone else.
  if (contact.user_id !== from.id) return;
  const phone = normalizeEthiopianPhone(contact.phone_number);
  if (phone) await setAccount(String(from.id), { phone, canMessage: true });
}

async function welcome(from) {
  const words = botText(await languageFor(from));
  await callTelegram("sendMessage", {
    chat_id: from.id,
    text: words.welcome,
    reply_markup: { inline_keyboard: [[openAppButton(words.open)]] },
  });
}

export async function handleUpdate(update) {
  const member = update?.my_chat_member;
  if (member?.chat?.type === "private") {
    await setAccount(String(member.chat.id), { canMessage: !GONE.includes(member.new_chat_member?.status) });
    return;
  }
  const message = update?.message;
  if (message?.chat?.type !== "private" || !Number.isSafeInteger(message.from?.id)) return;
  if (message.contact) return savePhone(message);
  if (message.write_access_allowed) {
    await setAccount(String(message.from.id), { canMessage: true });
    return;
  }
  if (typeof message.text === "string" && message.text.startsWith("/start")) {
    await setAccount(String(message.from.id), { canMessage: true });
    await welcome(message.from);
  }
}
