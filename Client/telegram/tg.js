// The only file that touches Telegram's script. Everything also works in a
// normal browser, where there is no Telegram.
const app = () => window.Telegram?.WebApp;
// Without launch data the script is loaded but we are not inside Telegram.
const inside = () => Boolean(app()?.initData);
const supports = (version) => inside() && app().isVersionAtLeast?.(version);

// The same as --bg and --card in styles.css.
const PAGE_COLOR = "#121417";
const BAR_COLOR = "#1c1f22";

/** Messages from Paysso arrive in the chat the screens are opened from. */
export const MESSAGES_IN_CHAT = true;

export const initData = () => app()?.initData ?? "";

export function startTelegram() {
  if (!inside()) return;
  app().ready();
  app().expand();
  // Telegram's own bars in Paysso's colours too, where it allows that.
  if (supports("6.9")) app().setHeaderColor(PAGE_COLOR);
  if (supports("6.1")) app().setBackgroundColor(PAGE_COLOR);
  if (supports("7.10")) app().setBottomBarColor(BAR_COLOR);
}

/** Shows Telegram's back button. False when the page has to draw its own. */
export function showBackButton(onBack) {
  if (!supports("6.1")) return false;
  app().BackButton.onClick(onBack);
  app().BackButton.show();
  return true;
}

export function hideBackButton(onBack) {
  if (!supports("6.1")) return;
  app().BackButton.offClick(onBack);
  app().BackButton.hide();
}

export const canRequestContact = () => Boolean(supports("6.9"));

/** Asks to share the phone number. Telegram sends it to the bot, not to us. */
export const requestContact = () =>
  new Promise((resolve) => {
    if (!canRequestContact()) return resolve(false);
    app().requestContact((shared) => resolve(Boolean(shared)));
  });

/** Asks to let the bot write, so confirmations can arrive. */
export const requestWriteAccess = () =>
  new Promise((resolve) => {
    if (!supports("6.9")) return resolve(false);
    app().requestWriteAccess((allowed) => resolve(Boolean(allowed)));
  });

export function openLink(url) {
  if (inside()) return app().openLink(url);
  if (!window.open(url, "_blank", "noopener")) window.location.assign(url);
}

// Telegram's own QR reader exists on phones only.
export const canScanWithTelegram = () => Boolean(supports("6.4")) && ["ios", "android"].includes(app().platform);

/** Opens the reader and gives the first code read to `onCode`, then closes. */
export const scanWithTelegram = (text, onCode) =>
  app().showScanQrPopup({ text }, (code) => {
    onCode(code);
    return true;
  });

export const canShareMessage = () => Boolean(supports("8.0"));
export const shareMessage = (id) => app().shareMessage(id);

/** A t.me link, which Telegram opens itself. */
export const openTelegramLink = (url) => (supports("6.1") ? app().openTelegramLink(url) : openLink(url));

export const haptic = (type) => {
  if (supports("6.1")) app().HapticFeedback.notificationOccurred(type);
};

/** A yes or no question, asked by Telegram where it can. */
export const askConfirm = (message) =>
  new Promise((resolve) => {
    if (supports("6.2")) app().showConfirm(message, (yes) => resolve(Boolean(yes)));
    else resolve(window.confirm(message));
  });

/** Asks before Telegram closes the app. */
export function setClosingConfirmation(on) {
  if (!supports("6.2")) return;
  if (on) app().enableClosingConfirmation();
  else app().disableClosingConfirmation();
}
