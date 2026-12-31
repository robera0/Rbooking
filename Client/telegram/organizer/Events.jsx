import { CalendarPlus, Plus } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { isCancelled, placeLabel, whenLabel } from "../lib/events.js";
import { Empty, Failed, Loading } from "../ui/States.jsx";
import Poster from "../ui/Poster.jsx";
import { splitEvents } from "./events.js";
import { money } from "./numbers.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { useOrganizer } from "./organizerApi.js";
import Approval from "./Approval.jsx";
import { isWaiting } from "./eventModel.js";

function Status({ event, waiting }) {
  const { sales } = event;
  if (isCancelled(event)) return <span className="pill">{tx("Event cancelled")}</span>;
  if (event.status === "draft") {
    return <span className={waiting ? "pill waiting" : "pill"}>{waiting ? tx("Waiting for approval") : tx("Draft · not on sale")}</span>;
  }
  return <span className="price">{sales && `${tx("{count} sold", { count: sales.sold })} · ${money(sales.netRevenue)}`}</span>;
}

function Row({ event, waiting, onOpen }) {
  return (
    <button type="button" className="card event-row" onClick={() => onOpen(event)}>
      <Poster event={event} />
      <span className="text">
        <span className="when">{whenLabel(event)}</span>
        <strong>{event.name}</strong>
        <span className="muted">{placeLabel(event)}</span>
        <Status event={event} waiting={waiting} />
      </span>
    </button>
  );
}

export default function Events({ onOpen, onCreate }) {
  const { data, error, loading, reload } = useLoad(() => api("/api/auth/admin/events", { as: "organizer" }), "org-events", {
    remember: true,
  });
  const approval = useOrganizer().data?.approval;
  if (!data && loading) return <Loading />;
  if (!data) return <Failed error={error} onRetry={reload} />;

  const { current, past } = splitEvents(data.events);
  const groups = [
    [tx("Today and upcoming"), current],
    [tx("Past events"), past],
  ];
  return (
    <>
      <Approval approval={approval} />
      {current.length + past.length === 0 && (
        <Empty icon={CalendarPlus} title={tx("No events yet")} text={tx("Create your first event to start selling tickets.")} />
      )}
      {groups.map(
        ([title, events]) =>
          events.length > 0 && (
            <section key={title}>
              <h2>{title}</h2>
              {events.map((event) => (
                <Row key={event._id} event={event} waiting={isWaiting(event, approval)} onOpen={onOpen} />
              ))}
            </section>
          ),
      )}
      <BottomButton onClick={onCreate}>
        <Plus size={20} aria-hidden="true" />
        {tx("Create event")}
      </BottomButton>
    </>
  );
}
