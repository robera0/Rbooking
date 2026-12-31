// What the shared screens ask of Telegram, done by the phone. Stands in for
// telegram/tg.js (same names) when the app is built.
import { Browser } from "@capacitor/browser";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } from "@capacitor/barcode-scanner";
import { isNative, setUpDevice } from "./native/device.js";
import { closedByPerson } from "./native/scanRules.js";

/** The app sends no messages: screens that promise one say something else. */
export const MESSAGES_IN_CHAT = false;
export const initData = () => "";
export const startTelegram = () => setUpDevice();
// The app draws its own back button.
export const showBackButton = () => false;
export const hideBackButton = () => {};
export const canRequestContact = () => false;
export const requestContact = () => Promise.resolve(false);
export const requestWriteAccess = () => Promise.resolve(false);

export function openLink(url) {
  if (isNative()) return Browser.open({ url }).catch(() => {});
  if (!window.open(url, "_blank", "noopener")) window.location.assign(url);
}

export const canScanWithTelegram = () => isNative();

export function scanWithTelegram(text, onCode, onFail) {
  const started = Date.now();
  return CapacitorBarcodeScanner.scanBarcode({ hint: CapacitorBarcodeScannerTypeHint.QR_CODE, scanInstructions: text })
    .then(({ ScanResult }) => ScanResult && onCode(ScanResult))
    .catch((failure) => !closedByPerson(failure?.code, Date.now() - started) && onFail?.());
}

export const canShareMessage = () => false;
export const shareMessage = () => {};
export const openTelegramLink = (url) => openLink(url);

export const haptic = (type) => {
  if (!isNative()) return;
  const kind = type === "success" ? NotificationType.Success : NotificationType.Error;
  Haptics.notification({ type: kind }).catch(() => {});
};

export const askConfirm = (message) => Promise.resolve(window.confirm(message));
// A phone app cannot ask before it is closed.
export const setClosingConfirmation = () => {};
