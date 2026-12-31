// How one event is selling.
import { useState } from "react";
import { tx } from "../../../src/i18n/index.js";
import { IMAGE_WIDTH } from "../../../src/lib/imageUrl.js";
import { track } from "../../../src/insights/track.js";
import { closedReason } from "../../../telegram/lib/events.js";
import Approval from "../../../telegram/organizer/Approval.jsx";
import EventActions from "../../../telegram/organizer/EventActions.jsx";
import { isPaidEvent, isWaiting } from "../../../telegram/organizer/eventModel.js";
import { splitEvents } from "../../../telegram/organizer/events.js";
import { percent, salesSummary } from "../../../telegram/organizer/numbers.js";
import { useOrganizer } from "../../../telegram/organizer/organizerApi.js";
import { Failed } from "../../../telegram/ui/States.jsx";
import { useLoad } from "../../../telegram/useLoad.js";
import { api } from "../../api.js";
import { useApp } from "../../context.js";
import { whenLine } from "../../events/format.js";
import { shareLink } from "../../native/device.js";
import Page from "../../ui/Page.jsx";
import Picture from "../../ui/Picture.jsx";
import Skeleton from "../../ui/Skeleton.jsx";

const Bar = ({ name, count, value, total }) => (
  <div className="sold-row">
    <p>
      <strong>{name}</strong>
      <span>{count}</span>
    </p>
    <div className="bar">
      <i style={{ width: `${percent(value, total)}%` }} />
    </div>
  </div>
);

function Figures({ sales }) {
  const { money, sold, refunded, checkedIn } = salesSummary(sales);
  return (
    <>
      <p className="big">{Number(money ?? 0).toLocaleString("en-US")}</p>
      <p className="big-note">{tx("Birr from {count} tickets", { count: sold })}</p>
      {refunded > 0 && <p className="quiet">{tx("Refunded: {amount}", { amount: refunded.toLocaleString("en-US") })}</p>}
      {sales.byTicketType.map((type) => (
        <Bar key={type.ticketId} name={type.name} count={tx("{count} of {total}", { count: type.sold, total: type.capacity })} value={type.sold} total={type.capacity} />
      ))}
      {checkedIn !== null && <Bar name={tx("At the door")} count={tx("{count} of {total} in", { count: checkedIn, total: sold })} value={checkedIn} total={sold} />}
    </>
  );
}

function ShareAndScan({ event }) {
  const { nav } = useApp();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ error: "", copied: false });
  const share = async () => {
    setBusy(true);
    setNote({ error: "", copied: false });
    try {
      const { link, text } = await api(`/api/telegram/events/${event._id}/share`, { method: "POST", as: "organizer" });
      const how = await shareLink({ text, url: link });
      setNote({ error: "", copied: how === "copied" });
      track("share", { how: how === "copied" ? "copy" : "native", eventId: event._id });
    } catch (failure) {
      setNote({ error: failure.message, copied: false });
    }
    setBusy(false);
  };
  return (
    <>
      {note.error && <p className="error" role="alert">{note.error}</p>}
      {note.copied && <span className="toast" role="status">{tx("Link copied")}</span>}
      <div className="bottom two">
        <button type="button" className="button secondary" disabled={busy} onClick={share}>
          {tx("Share")}
        </button>
        <button type="button" className="button" onClick={() => nav.go({ name: "scan" })}>
          {tx("Scan tickets")}
        </button>
      </div>
    </>
  );
}

const Heading = ({ event }) => (
  <div className="sales-head">
    <Picture event={event} width={IMAGE_WIDTH.thumb} />
    <div>
      <h1>{event.name}</h1>
      <p>{whenLine(event)}</p>
    </div>
  </div>
);

function Body({ event }) {
  const { nav } = useApp();
  const draft = event.status === "draft";
  const sales = useLoad(() => api(`/api/auth/admin/analytics/sales?eventId=${event._id}`, { as: "organizer" }), event._id);
  const organizer = useOrganizer();
  // Publishing can change where the organizer stands.
  const changed = (next) => {
    organizer.reload();
    nav.replace({ name: "sales", event: next });
  };
  const closed = draft ? "" : closedReason(event);
  const canShare = !draft && !closed && splitEvents([event]).current.length > 0;
  const waiting = isWaiting(event, organizer.data?.approval);
  return (
    <>
      <Heading event={event} />
      {draft && <p className="flag">{waiting ? tx("Waiting for approval") : tx("Draft · not on sale")}</p>}
      {closed && <p className="flag">{closed}</p>}
      {draft && isPaidEvent(event) && <Approval approval={organizer.data?.approval} paid labelled />}
      {!draft && !sales.data && sales.loading && <Skeleton blocks={[[54, "55%"], [60], [60]]} />}
      {!draft && !sales.data && !sales.loading && <Failed error={sales.error} onRetry={sales.reload} />}
      {!draft && sales.data && <Figures sales={sales.data} />}
      <EventActions event={event} waiting={waiting} withEdit={false} onPostpone={() => nav.go({ name: "postpone", event })} onChanged={changed} />
      {canShare && <ShareAndScan event={event} />}
    </>
  );
}

export default function Sales({ event }) {
  const { nav } = useApp();
  const edit = (
    <button type="button" className="link accent" onClick={() => nav.go({ name: "eventForm", eventId: event._id })}>
      {tx("Edit")}
    </button>
  );
  return (
    <Page back action={edit}>
      <Body key={`${event._id}:${event.updatedAt}`} event={event} />
    </Page>
  );
}
