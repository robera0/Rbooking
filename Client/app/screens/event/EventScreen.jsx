// One event: poster, facts, ticket rows and the bar that buys.
import { useEffect } from "react";
import { tx } from "../../../src/i18n/index.js";
import { isPostponed, postponedHeadline } from "../../../src/lib/postponed.js";
import GuestForm from "../../../telegram/buyer/GuestForm.jsx";
import PhoneField from "../../../telegram/buyer/PhoneField.jsx";
import { loadEvent, useCheckout } from "../../../telegram/buyer/useCheckout.js";
import { Failed } from "../../../telegram/ui/States.jsx";
import { useLoad } from "../../../telegram/useLoad.js";
import { useApp } from "../../context.js";
import { refreshSaved } from "../../offline/useTickets.js";
import Page from "../../ui/Page.jsx";
import Picture from "../../ui/Picture.jsx";
import Skeleton from "../../ui/Skeleton.jsx";
import BuyBar from "./BuyBar.jsx";
import { EventButtons, posterWidth } from "./EventHead.jsx";
import Facts from "./Facts.jsx";
import Tiers from "./Tiers.jsx";

// What was chosen, so signing in comes back to it.
const choices = new Map();

function useBuying({ event, tickets, freeMax }) {
  const { session, nav } = useApp();
  const buyer = session.buyer;
  const onReserved = (order) => {
    choices.delete(event._id);
    if (order.status === "paid") refreshSaved(buyer.me.email).catch(() => {});
    nav.replace({ name: order.status === "paid" ? "ticket" : "pay", orderId: order._id });
  };
  const checkout = useCheckout({
    event,
    tiers: tickets,
    freeMax,
    session: { me: { phone: buyer?.me.phone ?? "" }, paymentMode: session.paymentMode, siteUrl: session.siteUrl, canWrite: true },
    onReserved,
    initial: choices.get(event._id),
  });
  const { tier, quantity, phone } = checkout;
  useEffect(() => {
    choices.set(event._id, { tierId: tier?._id, quantity, phone });
  }, [event._id, tier?._id, quantity, phone]);
  const buy = () => (buyer ? checkout.start() : nav.go({ name: "signin", slot: "buyer" }));
  return { checkout, buy, buyer };
}

function Details({ event, checkout, signedIn }) {
  const about = event.desc || event.info;
  return (
    <div data-section="about">
      <h1 className="event-name">{event.name}</h1>
      <Facts event={event} />
      {isPostponed(event) && <p className="quiet">{postponedHeadline(event)}</p>}
      {checkout.closed && <p className="quiet">{checkout.closed}</p>}
      {checkout.offered.length === 0 && <p className="quiet">{tx("Tickets are not on sale yet.")}</p>}
      <Tiers checkout={checkout} showAvailability={event.showAvailability !== false} />
      {signedIn && checkout.tier && !checkout.closed && checkout.total > 0 && !checkout.onWebsiteOnly && (
        <PhoneField value={checkout.phone} error={checkout.phoneError} onChange={checkout.changePhone} />
      )}
      {checkout.error && <p className="error" role="alert">{checkout.error}</p>}
      {about && <p className="about">{about}</p>}
    </div>
  );
}

function Buying({ event, tickets, freeMax }) {
  const { checkout, buy, buyer } = useBuying({ event, tickets, freeMax });
  if (checkout.asking) {
    return (
      <Page back>
        <GuestForm fields={event.registrationForm.fields} quantity={checkout.quantity} busy={checkout.busy} error={checkout.error} onCancel={() => checkout.setAsking(false)} onDone={checkout.reserve} />
      </Page>
    );
  }
  const pictured = Boolean(event.pictures?.[0]);
  return (
    <Page over={<EventButtons event={event} />} className={pictured ? "edge poster-page" : "plain-page"}>
      <Picture event={event} width={posterWidth} className="hero" />
      <Details event={event} checkout={checkout} signedIn={Boolean(buyer)} />
      {!checkout.closed && checkout.offered.length > 0 && <BuyBar checkout={checkout} onBuy={buy} />}
    </Page>
  );
}

export default function EventScreen({ eventId }) {
  const { data, error, loading, reload } = useLoad(() => loadEvent(eventId), eventId);
  if (!data) {
    return (
      <Page back>
        {loading ? <Skeleton blocks={[[320], [36, "70%"], [64], [64]]} /> : <Failed error={error} onRetry={reload} />}
      </Page>
    );
  }
  return <Buying event={data.event} tickets={data.tickets} freeMax={data.freeMax} />;
}
