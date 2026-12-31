import { useCallback, useEffect, useRef, useState } from "react";
import { tx } from "../src/i18n/index.js";
import { showScreen } from "../src/insights/track.js";
import { useTimeFormat } from "../src/lib/useTimeFormat.js";
import { applyLanguage } from "../telegram/language.js";
import { api } from "./api.js";
import { AppContext } from "./context.js";
import { initialLanguage } from "./language.js";
import { hideSplash, leaveApp, onHardwareBack } from "./native/device.js";
import ScreenStack from "./navigation/ScreenStack.jsx";
import { screenName } from "./navigation/screenName.js";
import { ORGANIZER_TABS, isRoot, rootOf } from "./navigation/stack.js";
import { useStack } from "./navigation/useStack.js";
import Screen from "./Screen.jsx";
import { useSession } from "./session/useSession.js";
import TabBar from "./ui/TabBar.jsx";

const TOAST_MS = 6000;

function useLanguage(session, guarded) {
  const [language, setState] = useState(initialLanguage);
  // Every screen is drawn again, so unsaved work is asked about first.
  const setLanguage = (code) =>
    guarded(() => {
      applyLanguage(code);
      setState(code);
      // Remembered for emails; the screen has already changed.
      ["buyer", "organizer"].forEach((slot) => {
        if (session?.[slot]) api("/api/app/me", { method: "PATCH", body: { language: code }, as: slot }).catch(() => {});
      });
    });
  return [language, setLanguage];
}

function useStart(account, nav) {
  const ready = Boolean(account.session);
  const started = useRef(false);
  // An organizer who left the app on their events comes back to them.
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    nav.reset([{ name: rootOf(account.session.mode) }]);
    requestAnimationFrame(() => requestAnimationFrame(hideSplash));
  }, [ready, account.session, nav.reset]);
  // The organizer screens go when the organizer account does.
  const base = nav.stack[0].route.name;
  const stranded = ready && account.session.mode === "buyer" && ORGANIZER_TABS.includes(base) && base !== "account";
  useEffect(() => {
    if (stranded) nav.reset([{ name: "events" }]);
  }, [stranded, nav.reset]);
}

function useHardwareBack(nav) {
  const latest = useRef(nav);
  latest.current = nav;
  useEffect(() => onHardwareBack(() => (latest.current.canGoBack ? latest.current.back() : leaveApp())), []);
}

function Ended({ onDone }) {
  useEffect(() => {
    const timer = setTimeout(onDone, TOAST_MS);
    return () => clearTimeout(timer);
  }, [onDone]);
  return (
    <p className="toast" role="alert">
      {tx("Your session has ended. Please sign in again.")}
    </p>
  );
}

export default function App() {
  // Draws every screen again when the time format changes.
  useTimeFormat();
  const account = useSession();
  const nav = useStack();
  const [language, setLanguage] = useLanguage(account.session, nav.guarded);
  useStart(account, nav);
  useHardwareBack(nav);
  const { route } = nav;
  useEffect(() => {
    const timer = setTimeout(() => showScreen(screenName(route), route.eventId ?? route.event?._id ?? ""), 50);
    return () => clearTimeout(timer);
  }, [route]);
  const select = useCallback((name) => nav.go({ name }), [nav.go]);

  if (!account.session) return null;
  const value = { ...account, nav, language, setLanguage };
  return (
    <AppContext.Provider value={value}>
      {/* Keyed by language, so every text is read again when it changes. */}
      <div key={language} className="app">
        <TabBar mode={account.session.mode} active={nav.stack[0].route.name} hidden={!isRoot(route.name)} onSelect={select} />
        <ScreenStack stack={nav.stack} onBack={nav.back}>
          {(item) => <Screen key={item.version} route={item.route} />}
        </ScreenStack>
        {account.ended && <Ended onDone={account.dismissEnded} />}
      </div>
    </AppContext.Provider>
  );
}
