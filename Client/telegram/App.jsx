import { useEffect, useState } from "react";
import { tx } from "../src/i18n/index.js";
import { api, setTokens, whenSignedOut } from "./api.js";
import { useLoad, forgetLoad } from "./useLoad.js";
import { applyLanguage } from "./language.js";
import { hideBackButton, initData, showBackButton } from "./tg.js";
import { isRoot, startParamOf } from "./lib/route.js";
import { Header, TabBar } from "./ui/Chrome.jsx";
import { Empty, Failed, Loading } from "./ui/States.jsx";
import Screen from "./Screen.jsx";
import { useNavigation } from "./useNavigation.js";
import { useTimeFormat } from "../src/lib/useTimeFormat.js";
import { showScreen } from "../src/insights/track.js";

// In development only, a normal browser can ask the dev server for signed
// launch data (devPlugin.js). A production build has neither.
async function launchData() {
  if (initData() || !import.meta.env.DEV) return initData();
  const response = await fetch(`/__telegram-dev/init-data${window.location.search}`);
  return response.ok ? (await response.json()).initData : "";
}

async function signIn() {
  const data = await launchData();
  if (!data) return { outside: true };
  const session = await api("/api/telegram/session", { method: "POST", body: { initData: data } });
  setTokens(session);
  applyLanguage(session.me.language);
  return { ...session, startParam: startParamOf(session, window.location.search) };
}

export default function App() {
  // Draws every screen again when the time format changes.
  useTimeFormat();
  const { data: signedIn, error, loading, reload } = useLoad(signIn, "session");
  // Connecting and disconnecting change parts of the sign-in answer.
  const [changes, setChanges] = useState({});
  const session = signedIn && { ...signedIn, ...changes };
  const [wantsOrganizer, setWantsOrganizer] = useState(false);
  const [chosen, setChosen] = useState("");
  const [ended, setEnded] = useState(false);
  const navigation = useNavigation(session);
  const { route, deep, back } = navigation;
  const [ownBack, setOwnBack] = useState(false);
  const language = chosen || session?.me?.language || "en";

  useEffect(() => whenSignedOut(() => setEnded(true)), []);
  useEffect(() => {
    if (signedIn?.startParam === "organizer") setWantsOrganizer(true);
  }, [signedIn?.startParam]);
  useEffect(() => {
    if (!deep) return setOwnBack(false);
    setOwnBack(!showBackButton(back));
    return () => hideBackButton(back);
  }, [deep, back]);

  // Tells visit counting which screen is up. Waits a moment, so the screen a
  // link opens is counted and not the list shown for an instant before it.
  const signedInNow = Boolean(session && !session.outside);
  useEffect(() => {
    if (!signedInNow) return undefined;
    const timer = setTimeout(() => showScreen(`tg:/${route.name}`, route.eventId ?? ""), 50);
    return () => clearTimeout(timer);
  }, [signedInNow, route]);

  const organizerConnected = Boolean(session?.organizerToken);
  const mode = wantsOrganizer && organizerConnected ? "organizer" : "buyer";
  const switchMode = (next) =>
    navigation.go({ name: next === "organizer" ? "orgEvents" : "events" }, () => setWantsOrganizer(next === "organizer"));
  const applySession = ({ token, organizerToken, me, paymentMode }, goTo) => {
    setTokens({ token, organizerToken });
    // It may now be another organizer's list.
    forgetLoad("org-events");
    setChanges({ ...changes, token, organizerToken, me, paymentMode });
    if (!organizerToken) setWantsOrganizer(false);
    if (!goTo) return;
    setWantsOrganizer(goTo === "orgEvents");
    navigation.go({ name: goTo });
  };
  const notify = (notifySales) => setChanges({ ...changes, me: { ...session.me, notifySales } });

  // Every screen is read again, so unsaved work is asked about first.
  const changeLanguage = (code) =>
    navigation.guarded(() => {
      applyLanguage(code);
      setChosen(code);
      // Remembered for the bot's messages; the screen has already changed.
      api("/api/telegram/me", { method: "PATCH", body: { language: code } }).catch(() => {});
    });

  if (loading && !session) return <main><Loading /></main>;
  if (error) return <main><Failed error={error} onRetry={reload} /></main>;
  if (session.outside) {
    return <main><Empty title={tx("Open this page from Telegram")} text={tx("Paysso in Telegram opens from the Paysso bot or an event link.")} /></main>;
  }
  if (ended) {
    return <main><Empty title={tx("Your session has ended")} text={tx("Close this page and open it again from Telegram.")} /></main>;
  }
  const parent = {
    ticket: "tickets",
    pay: "tickets",
    sales: "orgEvents",
    eventForm: "orgEvents",
    postpone: "orgEvents",
    connect: "account",
    organize: "account",
    organizer: "account",
  }[route.name];
  const active = isRoot(route.name) ? route.name : (parent ?? "events");
  const showTabs = isRoot(route.name) || route.name === "ticket" || route.name === "sales";
  return (
    // Keyed by language, so every text is read again when it changes.
    <div key={language} className={showTabs ? "tabbed" : undefined}>
      <Header
        onBack={ownBack ? back : null}
        onHome={() => navigation.go({ name: mode === "organizer" ? "orgEvents" : "events" })}
        language={language}
        onLanguage={changeLanguage}
        mode={mode}
        onMode={organizerConnected ? () => switchMode(mode === "organizer" ? "buyer" : "organizer") : null}
      />
      <main>
        <Screen
          session={session}
          navigation={navigation}
          language={language}
          onLanguage={changeLanguage}
          onSession={applySession}
          onNotify={notify}
        />
      </main>
      {/* The screens with one main action keep the bottom for it. */}
      {showTabs && (
        <TabBar mode={mode} active={active} onSelect={(name) => navigation.go({ name })} />
      )}
    </div>
  );
}
