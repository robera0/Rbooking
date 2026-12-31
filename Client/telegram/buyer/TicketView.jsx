import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { isPostponed, postponedHeadline } from "../../src/lib/postponed.js";
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { isCancelled } from "../lib/events.js";
import Facts from "../ui/Facts.jsx";
import { Empty, Failed, Loading } from "../ui/States.jsx";
import { useOrder } from "./useOrder.js";

const Qr = ({ src, alt, used }) => <img className={used ? "qr used" : "qr"} src={src} alt={alt} />;

// The same choice as on the website: one code for the group, or one a person.
function Codes({ order }) {
  const [shown, setShown] = useState(0);
  const several = order.quantity > 1;
  const { data, error, reload } = useLoad(
    () => (several ? api(`/api/auth/tickets_home/${order._id}/seats`) : Promise.resolve({ seats: [] })),
    order._id,
  );
  const seat = data?.seats.find((option) => option.seat === shown);
  return (
    <>
      {seat ? (
        <Qr src={seat.qrCode} used={seat.used} alt={tx("Entry QR for person {number}", { number: seat.seat })} />
      ) : (
        <Qr src={order.qrCode} alt={tx("Entry QR code")} />
      )}
      <strong>
        {seat
          ? tx("Person {number} of {total}", { number: seat.seat, total: order.quantity })
          : tx(several ? "Admits {count} people" : "Admits one person", { count: order.quantity })}
        , {order.ticketId?.name}
      </strong>
      <p className={seat?.used ? "error" : "muted"}>{seat?.used ? tx("Already used") : tx("Show this at the door")}</p>
      {error && <Failed error={error} onRetry={reload} />}
      {several && data?.seats.length > 0 && (
        <div className="chips">
          <button type="button" aria-pressed={!seat} onClick={() => setShown(0)}>
            {tx("Enter together")}
          </button>
          {data.seats.map((option) => (
            <button key={option.seat} type="button" aria-pressed={shown === option.seat} onClick={() => setShown(option.seat)}>
              {tx("Ticket {number}", { number: option.seat })}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export default function TicketView({ orderId }) {
  const { data: order, error, loading, reload } = useOrder(orderId);
  if (loading && !order) return <Loading rows={2} />;
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!order) return <Empty title={tx("Ticket not found")} />;
  const event = order.ticketId?.eventId;
  return (
    <div className="pass">
      <div className="pass-top">
        <h1>{event?.name}</h1>
        <Facts event={event} />
        {isPostponed(event) && <p className="notice">{postponedHeadline(event, { holder: true })}</p>}
        {isCancelled(event) && (
          <p className="notice">{tx("This event was cancelled. Contact the organizer about a refund.")}</p>
        )}
      </div>
      {!isCancelled(event) && (
        <div className="pass-code">
          <Codes order={order} />
        </div>
      )}
    </div>
  );
}
