// What the app asks of the phone, apart from what the shared screens ask
// (platform.js). Everything also works in a plain browser.
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { Keyboard } from "@capacitor/keyboard";
import { Network } from "@capacitor/network";
import { Share } from "@capacitor/share";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";

export const isNative = () => Capacitor.isNativePlatform();

// A phone that refuses one of these still works without it.
const quietly = (work) => Promise.resolve().then(work).catch(() => {});

function watchKeyboard() {
  const open = () => document.documentElement.classList.add("keyboard");
  const close = () => document.documentElement.classList.remove("keyboard");
  quietly(() => Keyboard.addListener("keyboardWillShow", open));
  quietly(() => Keyboard.addListener("keyboardWillHide", close));
  quietly(() =>
    Keyboard.addListener("keyboardDidShow", () => document.activeElement?.scrollIntoView({ block: "center" })),
  );
}

export function setUpDevice() {
  if (!isNative()) return;
  // "Dark" is the style for a dark page: light text.
  quietly(() => StatusBar.setStyle({ style: Style.Dark }));
  watchKeyboard();
}

export const hideSplash = () => isNative() && quietly(() => SplashScreen.hide());

/** Android's back button. The handler is told to leave at the root. */
export function onHardwareBack(handler) {
  if (!isNative()) return () => {};
  const listening = App.addListener("backButton", handler);
  return () => quietly(async () => (await listening).remove());
}
export const leaveApp = () => quietly(() => App.exitApp());

export function onOnline(handler) {
  const listening = Network.addListener("networkStatusChange", (status) => status.connected && handler());
  return () => quietly(async () => (await listening).remove());
}

export function keepScreenOn() {
  if (!isNative()) return () => {};
  quietly(() => KeepAwake.keepAwake());
  return () => quietly(() => KeepAwake.allowSleep());
}

/** The phone's share sheet. Answers "copied" where there is none. */
export async function shareLink({ text, url }) {
  if (isNative() || navigator.share) {
    // Closing the sheet is not an error.
    await quietly(() => Share.share({ text, url, dialogTitle: text }));
    return "shared";
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
