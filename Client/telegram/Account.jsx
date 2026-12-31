import { useState } from "react";
import { CalendarPlus, Link2, Store, UserRound } from "lucide-react";
import { tx } from "../src/i18n/index.js";
import { api } from "./api.js";
import Item from "./ui/Item.jsx";
import TimeFormat from "./ui/TimeFormat.jsx";
import ChoiceLine from "../src/insights/ChoiceLine.jsx";

function Connected({ title, detail, slot, onDone }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const disconnect = async () => {
    setError("");
    try {
      onDone(await api(`/api/telegram/connect/${slot}`, { method: "DELETE" }));
    } catch (failure) {
      setError(failure.message);
    }
  };
  return (
    <div className="item">
      <UserRound size={22} aria-hidden="true" />
      <span>
        {title}
        {detail && <span className="muted">{detail}</span>}
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
      </span>
      <button type="button" className="link accent" onClick={asking ? disconnect : () => setAsking(true)}>
        {asking ? tx("Tap again to disconnect") : tx("Disconnect")}
      </button>
    </div>
  );
}

function Organizer({ me, onOpen, onConnect, onSession }) {
  const connect = <Item icon={Link2} title={tx("Connect organizer account")} onClick={() => onConnect("organizer")} />;
  if (!me.connected.organizer) {
    return (
      <>
        <Item
          icon={CalendarPlus}
          title={tx("Organize events")}
          detail={tx("Create an event and sell tickets.")}
          onClick={() => onOpen("organize")}
        />
        {connect}
      </>
    );
  }
  return (
    <>
      <Item icon={Store} title={tx("Organizer details")} detail={tx("Name, phone and payment accounts")} onClick={() => onOpen("organizer")} />
      {me.madeInTelegram ? connect : <Connected title={tx("Organizer account")} slot="organizer" onDone={onSession} />}
    </>
  );
}

export default function Account({ session, language, onLanguage, onOpen, onConnect, onSession }) {
  const { me } = session;
  return (
    <>
      <div className="profile" data-private>
        <span className="avatar" aria-hidden="true">
          {[...(me.name ?? "")][0]}
        </span>
        <div>
          <h1>{me.name}</h1>
          <p className="muted">{me.phone || tx("Signed in with Telegram")}</p>
        </div>
      </div>

      <h2>{tx("Paysso accounts")}</h2>
      <div className="group">
        <Organizer me={me} onOpen={onOpen} onConnect={onConnect} onSession={onSession} />
        {me.connected.buyer ? (
          <Connected title={tx("Your Paysso account")} detail={me.connected.buyer} slot="buyer" onDone={onSession} />
        ) : (
          <Item icon={UserRound} title={tx("Connect your Paysso account")} onClick={() => onConnect("buyer")} />
        )}
      </div>

      <h2>{tx("Language")}</h2>
      <div className="segments">
        {[
          ["en", "English"],
          ["am", "አማርኛ"],
        ].map(([code, name]) => (
          <button key={code} type="button" data-step="language" data-step-to={code} data-track={`language-${code}`} aria-pressed={language === code} onClick={() => onLanguage(code)}>
            {name}
          </button>
        ))}
      </div>

      <h2>{tx("Time format")}</h2>
      <TimeFormat />

      <ChoiceLine className="muted row" buttonClass="link accent" />
    </>
  );
}
