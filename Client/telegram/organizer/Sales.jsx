import { useState } from "react";
import { Bell, Send } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { closedReason } from "../lib/events.js";
import CopyLink from "../ui/CopyLink.jsx";
import Facts from "../ui/Facts.jsx";
import { BottomButton } from "../ui/BottomButton.jsx";
import { Failed, Loading } from "../ui/States.jsx";
import { money, percent, salesSummary } from "./numbers.js";
import { useShare } from "./useShare.js";
import { splitEvents } from "./events.js";
import { useOrganizer } from "./organizerApi.js";
import Approval from "./Approval.jsx";
import EventActions from "./EventActions.jsx";
import { isPaidEvent, isWaiting } from "./eventModel.js";

// The one setting kept on the Telegram account, so it uses the buyer token.
function SaleMessages({ on, onChange }) {
  const [error, setError] = useState("");
  const toggle = async () => {
    setError("");
    onChange(!on);
    try {
      await api("/api/telegram/me", { method: "PATCH", body: { notifySales: !on } });
    } catch (failure) {
      onChange(on);
      setError(failure.message);
    }
  };
  return (
    <section>
      <h2>{tx("Tell me in chat")}</h2>
      <div className="group">
        <button type="button" role="switch" aria-checked={on} className="item" onClick={toggle}>
          <Bell size={22} aria-hidden="true" />
          <span>{tx("When a ticket sells")}</span>
          <span className="toggle-track" aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function ShareButton({ eventId }) {
  const { busy, error, share } = useShare(eventId, "organizer");
  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <BottomButton busy={busy} onClick={share}>
        <Send size={20} aria-hidden="true" />
        {tx("Share to a channel")}
      </BottomButton>
    </>
  );
}

function Figures({ sales }) {
  const summary = salesSummary(sales);
  return (
    <>
      <div className="card figures">
        <span className="muted">{tx("Sales")}</span>
        <strong className="money">{money(summary.money)}</strong>
        <span className="muted">{tx("{count} of {total} tickets sold", { count: summary.sold, total: summary.capacity })}</span>
        {summary.refunded > 0 && <span className="muted">{tx("Refunded: {amount}", { amount: money(summary.refunded) })}</span>}
      </div>
      {sales.byTicketType.length > 0 && (
        <section>
          <h2>{tx("By ticket")}</h2>
          <div className="card">
            {sales.byTicketType.map((type) => (
              <div key={type.ticketId} className="type">
                <div className="row">
                  <span>{type.name}</span>
                  <span>{tx("{count} of {total}", { count: type.sold, total: type.capacity })}</span>
                </div>
                <div className="bar">
                  <i style={{ width: `${percent(type.sold, type.capacity)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function Sales({ event, linkStart, notifySales, onNotify, onEdit, onPostpone, onChanged }) {
  const draft = event.status === "draft";
  const { data, error, loading, reload } = useLoad(
    () => api(`/api/auth/admin/analytics/sales?eventId=${event._id}`, { as: "organizer" }),
    event._id,
  );
  const organizer = useOrganizer();
  // Publishing can change where the organizer stands.
  const changed = (next) => {
    organizer.reload();
    onChanged(next);
  };
  const closed = draft ? "" : closedReason(event);
  // Over, cancelled or unpublished events have nothing to announce.
  const canShare = !draft && !closed && splitEvents([event]).current.length > 0;
  const paid = isPaidEvent(event);
  const waiting = isWaiting(event, organizer.data?.approval);
  return (
    <>
      <h1>{event.name}</h1>
      <Facts event={event} />
      {draft && <span className={waiting ? "pill waiting status" : "pill status"}>{waiting ? tx("Waiting for approval") : tx("Draft · not on sale")}</span>}
      {closed && <span className="pill status">{closed}</span>}
      {canShare && (
        <div className="share">
          <CopyLink event={event} linkStart={linkStart} />
        </div>
      )}
      {draft && paid && <Approval approval={organizer.data?.approval} paid labelled />}
      {!draft && !data && loading && <Loading rows={2} />}
      {!draft && !data && !loading && <Failed error={error} onRetry={reload} />}
      {!draft && data && <Figures sales={data} />}
      <EventActions event={event} waiting={waiting} onEdit={onEdit} onPostpone={onPostpone} onChanged={changed} />
      {!draft && !closed && <SaleMessages on={notifySales} onChange={onNotify} />}
      {canShare && <ShareButton eventId={event._id} />}
    </>
  );
}
