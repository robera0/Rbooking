// Tickets stacked like a wallet, then past events as a listing.
import { tx } from "../../../src/i18n/index.js";
import { IMAGE_WIDTH } from "../../../src/lib/imageUrl.js";
import { isCancelled, isOver, startOf } from "../../../telegram/lib/events.js";
import { Failed } from "../../../telegram/ui/States.jsx";
import { useApp } from "../../context.js";
import EventLine from "../../events/EventLine.jsx";
import { whenLine } from "../../events/format.js";
import { useTickets } from "../../offline/useTickets.js";
import Page from "../../ui/Page.jsx";
import Picture from "../../ui/Picture.jsx";
import PullRefresh from "../../ui/PullRefresh.jsx";
import Skeleton from "../../ui/Skeleton.jsx";
import SavedLine from "./SavedLine.jsx";

const eventOf = (order) => order.ticketId?.eventId;

function split(orders) {
  const open = orders.filter((order) => order.status === "paid" || new Date(order.expiresAt) > new Date());
  const sorted = [...open].sort((a, b) => startOf(eventOf(a)) - startOf(eventOf(b)));
  return {
    coming: sorted.filter((order) => !isOver(eventOf(order))),
    past: sorted.filter((order) => isOver(eventOf(order)) && order.status === "paid").reverse(),
  };
}

function WalletCard({ order, onOpen }) {
  const event = eventOf(order);
  const cancelled = isCancelled(event);
  return (
    <button type="button" className={cancelled ? "wallet-card cancelled" : "wallet-card"} onClick={() => onOpen(order)}>
      <Picture event={event} width={IMAGE_WIDTH.thumb} className="mini" />
      <span>
        <strong>{event?.name ?? tx("Event")}</strong>
        <small>{whenLine(event)}</small>
        <small>
          {order.quantity} × {order.ticketId?.name}
        </small>
        {cancelled && <small className="flag">{tx("Event cancelled")}</small>}
        {!cancelled && order.status !== "paid" && <small className="flag">{tx("Waiting for payment")}</small>}
      </span>
    </button>
  );
}

function Wallet({ orders }) {
  const { nav } = useApp();
  const { coming, past } = split(orders);
  const open = (order) => nav.go({ name: order.status === "paid" ? "ticket" : "pay", orderId: order._id });
  return (
    <>
      {coming.length > 0 && (
        <div className="wallet">
          {coming.map((order) => (
            <WalletCard key={order._id} order={order} onOpen={open} />
          ))}
        </div>
      )}
      {past.length > 0 && (
        <section className="listing">
          <h2>{tx("Past events")}</h2>
          {past.map((order) => (
            <EventLine selling={false} key={order._id} event={eventOf(order)} onOpen={() => open(order)} />
          ))}
        </section>
      )}
      {!coming.length && !past.length && <NoTickets />}
    </>
  );
}

function NoTickets() {
  const { nav } = useApp();
  return (
    <div className="state">
      <h2>{tx("No tickets yet")}</h2>
      <button type="button" className="button" onClick={() => nav.go({ name: "events" })}>
        {tx("Find events")}
      </button>
    </div>
  );
}

function SignedOut() {
  const { nav } = useApp();
  return (
    <div className="state">
      <h2>{tx("Sign in to see your tickets")}</h2>
      <button type="button" className="button" onClick={() => nav.go({ name: "signin", slot: "buyer" })}>
        {tx("Sign in")}
      </button>
    </div>
  );
}

function Mine({ email }) {
  const { orders, savedAt, offline, loading, error, reload } = useTickets(email);
  return (
    <>
      <PullRefresh onRefresh={reload} />
      {offline && <SavedLine savedAt={savedAt} />}
      {!orders && loading && <Skeleton blocks={[[104], [104], [104]]} />}
      {!orders && error && <Failed error={error} onRetry={reload} />}
      {orders && <Wallet orders={orders} />}
    </>
  );
}

export default function Tickets() {
  const { session } = useApp();
  return (
    <Page memory="tickets">
      <h1 className="title">{tx("Your tickets")}</h1>
      {session.buyer ? <Mine email={session.buyer.me.email} /> : <SignedOut />}
    </Page>
  );
}
