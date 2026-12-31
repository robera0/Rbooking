// The paper ticket shown at the door.
import { useEffect } from "react";
import { tx } from "../../../src/i18n/index.js";
import { IMAGE_WIDTH } from "../../../src/lib/imageUrl.js";
import { isPostponed, postponedHeadline } from "../../../src/lib/postponed.js";
import { isCancelled } from "../../../telegram/lib/events.js";
import { Failed } from "../../../telegram/ui/States.jsx";
import { useApp } from "../../context.js";
import { startParts, venueName } from "../../events/format.js";
import { keepScreenOn } from "../../native/device.js";
import { useTickets } from "../../offline/useTickets.js";
import Page from "../../ui/Page.jsx";
import Picture from "../../ui/Picture.jsx";
import Skeleton from "../../ui/Skeleton.jsx";
import { ShareEvent } from "../event/EventHead.jsx";
import SavedLine from "./SavedLine.jsx";
import TicketCodes from "./TicketCodes.jsx";

const Fact = ({ label, value }) =>
  value ? (
    <div>
      {label}
      <b>{value}</b>
    </div>
  ) : null;

function Paper({ order, seats }) {
  const event = order.ticketId?.eventId;
  const { date, time } = startParts(event);
  const cancelled = isCancelled(event);
  return (
    <article className="paper">
      <Picture event={event} width={IMAGE_WIDTH.card} className="paper-art" />
      <div className="paper-facts">
        <h1>{event?.name}</h1>
        <div>
          <Fact label={tx("Date")} value={date} />
          <Fact label={tx("Starts")} value={time} />
          <Fact label={tx("Place")} value={venueName(event)} />
          <Fact label={tx("Ticket")} value={`${order.quantity} × ${order.ticketId?.name}`} />
        </div>
        {isPostponed(event) && <p>{postponedHeadline(event, { holder: true })}</p>}
      </div>
      <div className="tear" aria-hidden="true">
        <i />
        <i />
      </div>
      {cancelled ? (
        <p className="cancelled-note">{tx("This event was cancelled. Contact the organizer about a refund.")}</p>
      ) : (
        <TicketCodes order={order} seats={seats} />
      )}
    </article>
  );
}

function Mine({ orderId }) {
  const { session, nav } = useApp();
  const { orders, seats, savedAt, offline, loading, error, reload } = useTickets(session.buyer?.me.email);
  const order = orders?.find((item) => item._id === orderId);
  const paid = order?.status === "paid";
  useEffect(() => {
    if (order && !paid) nav.replace({ name: "pay", orderId });
  }, [order, paid, orderId, nav.replace]);
  useEffect(() => (paid ? keepScreenOn() : undefined), [paid]);
  const share = paid && <ShareEvent event={order.ticketId?.eventId} className="icon" />;

  return (
    <Page back title={tx("Ticket")} action={share}>
      {offline && paid && <SavedLine savedAt={savedAt} />}
      {!paid && loading && <Skeleton blocks={[[190], [150], [250]]} />}
      {!paid && error && <Failed error={error} onRetry={reload} />}
      {!order && !loading && !error && <p className="quiet">{tx("Ticket not found")}</p>}
      {paid && <Paper order={order} seats={seats[order._id]} />}
    </Page>
  );
}

export default Mine;
