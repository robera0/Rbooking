import { Ticket } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { isCancelled, whenLabel } from "../lib/events.js";
import { Empty, Failed, Loading } from "../ui/States.jsx";
import Poster from "../ui/Poster.jsx";

const statusLabel = (order) => {
  if (isCancelled(order.ticketId?.eventId)) return tx("Event cancelled");
  if (order.status === "paid" && order.totalAmount === 0) return tx("Free");
  return order.status === "paid" ? tx("Paid") : tx("Waiting for payment");
};

function TicketRow({ order, onOpen }) {
  const event = order.ticketId?.eventId;
  return (
    <button type="button" className="card event-row" onClick={() => onOpen(order)}>
      <Poster event={event} />
      <span className="text">
        <span className="when">{whenLabel(event)}</span>
        <strong>{event?.name ?? tx("Event")}</strong>
        <span className="muted">
          {order.quantity} × {order.ticketId?.name}
        </span>
        <span className={order.status === "paid" ? "pill" : "pill waiting"}>{statusLabel(order)}</span>
      </span>
    </button>
  );
}

export default function Tickets({ onOpen, onBrowse }) {
  const { data, error, loading, reload } = useLoad(() => api("/api/auth/tickets_home"), "tickets");
  if (!data && loading) return <Loading />;
  if (!data) return <Failed error={error} onRetry={reload} />;
  if (data.events.length === 0) {
    return (
      <Empty
        icon={Ticket}
        title={tx("No tickets yet")}
        text={tx("Tickets you buy will appear here, scannable at the door.")}
        action={
          <button type="button" className="button" onClick={onBrowse}>
            {tx("Find events")}
          </button>
        }
      />
    );
  }
  return (
    <>
      <h1>{tx("My tickets")}</h1>
      {data.events.map((order) => (
        <TicketRow key={order._id} order={order} onOpen={onOpen} />
      ))}
    </>
  );
}
