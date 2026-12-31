import { tx } from "../../src/i18n/index.js";
import ChoiceLine from "../../src/insights/ChoiceLine.jsx";
import TimeFormat from "../../telegram/ui/TimeFormat.jsx";
import { useApp } from "../context.js";
import { openLink } from "../platform.js";
import Page from "../ui/Page.jsx";
import Row from "../ui/Row.jsx";

const LANGUAGES = [["en", "English"], ["am", "አማርኛ"]];

function Settings() {
  const { language, setLanguage } = useApp();
  return (
    <>
      <h2>{tx("Language")}</h2>
      <div className="segments">
        {LANGUAGES.map(([code, name]) => (
          <button key={code} type="button" data-step="language" data-step-to={code} data-track={`language-${code}`} aria-pressed={language === code} onClick={() => setLanguage(code)}>
            {name}
          </button>
        ))}
      </div>
      <h2>{tx("Time format")}</h2>
      <TimeFormat />
    </>
  );
}

// Moving between buying and organizing.
function OtherSide() {
  const { session, nav, setMode } = useApp();
  const switchTo = (mode) => nav.go({ name: mode === "organizer" ? "orgEvents" : "events" }, () => setMode(mode));
  if (session.mode === "organizer") return <Row title={tx("Buy tickets")} onClick={() => switchTo("buyer")} />;
  if (session.organizer) return <Row title={tx("Your events")} detail={session.organizer.me.name} onClick={() => switchTo("organizer")} />;
  return (
    <>
      <Row title={tx("Organizer sign in")} onClick={() => nav.go({ name: "signin", slot: "organizer" })} />
      <Row title={tx("Create organizer account")} onClick={() => nav.go({ name: "signup", slot: "organizer" })} />
    </>
  );
}

function Rows() {
  const { session, nav, signOut } = useApp();
  const slot = session.mode;
  const signedIn = Boolean(session[slot]);
  return (
    <div className="lines">
      {slot === "organizer" && <Row title={tx("Organizer details")} onClick={() => nav.go({ name: "details" })} />}
      <OtherSide />
      <Row title={tx("Terms and conditions")} onClick={() => openLink(`${session.siteUrl}/termsAndConditions`)} />
      <Row title={tx("Privacy")} onClick={() => openLink(`${session.siteUrl}/privacy.html`)} />
      <Row title={tx("Forgot password")} onClick={() => openLink(`${session.siteUrl}/forgot-password`)} />
      {signedIn && <Row title={tx("Delete account")} onClick={() => nav.go({ name: "delete", slot })} />}
      {signedIn && (
        <Row
          title={tx("Sign out")}
          leads={false}
          onClick={() => {
            signOut(slot);
            if (slot === "organizer") nav.reset([{ name: "account" }]);
          }}
        />
      )}
    </div>
  );
}

function Who() {
  const { session, nav } = useApp();
  const account = session[session.mode];
  if (account) {
    return (
      <header className="who" data-private>
        <h1 className="title">{account.me.name || account.me.email}</h1>
        <p>{account.me.email}</p>
      </header>
    );
  }
  return (
    <header className="who">
      <h1 className="title">{tx("Account")}</h1>
      <div className="two-buttons">
        <button type="button" className="button" onClick={() => nav.go({ name: "signin", slot: "buyer" })}>
          {tx("Sign in")}
        </button>
        <button type="button" className="button secondary" onClick={() => nav.go({ name: "signup", slot: "buyer" })}>
          {tx("Create account")}
        </button>
      </div>
    </header>
  );
}

export default function Account() {
  return (
    <Page memory="account">
      <Who />
      <Settings />
      <Rows />
      <ChoiceLine className="counting" buttonClass="link accent" />
    </Page>
  );
}
