import { Send } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { formatBirr } from "../../src/lib/checkout.js";
import { IMAGE_WIDTH } from "../../src/lib/imageUrl.js";
import { isPostponed, postponedHeadline } from "../../src/lib/postponed.js";
import { closedReason } from "../lib/events.js";
import { useLoad } from "../useLoad.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { Failed, Loading } from "../ui/States.jsx";
import CopyLink from "../ui/CopyLink.jsx";
import Facts from "../ui/Facts.jsx";
import VenueMap from "../ui/VenueMap.jsx";
import Poster, { hasPicture } from "../ui/Poster.jsx";
import TicketPicker from "./TicketPicker.jsx";
import PhoneField from "./PhoneField.jsx";
import GuestForm from "./GuestForm.jsx";
import { useShare } from "../organizer/useShare.js";
import { loadEvent as load, useCheckout } from "./useCheckout.js";

const buttonLabel = (quantity, total) => {
  if (total === 0) return tx(quantity > 1 ? "Get free tickets" : "Get free ticket");
  const price = formatBirr(total);
  return quantity > 1 ? tx("Buy {count} tickets, {price}", { count: quantity, price }) : tx("Buy ticket, {price}", { price });
};

// Sends the event as a card whose button opens this same page.
function ShareEvent({ event, linkStart }) {
  const { busy, error, share } = useShare(event._id, "buyer");
  return (
    <div className="share">
      <button type="button" className="pill-button" data-track="share-event" disabled={busy} aria-busy={busy} onClick={share}>
        <Send size={18} aria-hidden="true" />
        {tx("Share event")}
      </button>
      <CopyLink event={event} linkStart={linkStart} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function About({ event, linkStart }) {
  return (
    <div data-section="about">
      {hasPicture(event) && <Poster event={event} width={IMAGE_WIDTH.card} className="banner" />}
      <h1>{event.name}</h1>
      <Facts event={event} />
      {!closedReason(event) && <ShareEvent event={event} linkStart={linkStart} />}
      {isPostponed(event) && <p className="notice">{postponedHeadline(event)}</p>}
      {(event.desc || event.info) && <p className="about">{event.desc || event.info}</p>}
      <VenueMap event={event} />
    </div>
  );
}

function Checkout({ event, tiers, freeMax, session, onReserved }) {
  const { offered, tier, closed, quantity, total, onWebsiteOnly, phone, changePhone, phoneError, asking, setAsking, busy, error, chooseTier, setWanted, reserve, start } =
    useCheckout({ event, tiers, freeMax, session, onReserved });

  if (asking) {
    return <GuestForm fields={event.registrationForm.fields} quantity={quantity} busy={busy} error={error} onCancel={() => setAsking(false)} onDone={reserve} />;
  }
  return (
    <>
      <About event={event} linkStart={session.eventLinkStart} />
      {closed && <p className="notice">{closed}</p>}
      {offered.length === 0 && <p className="notice">{tx("Tickets are not on sale yet.")}</p>}
      <TicketPicker
        tiers={offered}
        tier={tier}
        quantity={quantity}
        showAvailability={event.showAvailability !== false}
        closed={Boolean(closed)}
        onTier={chooseTier}
        onQuantity={setWanted}
      />
      {tier && !closed && total > 0 && !onWebsiteOnly && (
        <PhoneField value={phone} error={phoneError} onChange={changePhone} />
      )}
      {onWebsiteOnly && <p className="notice">{tx("Paid tickets for this event are sold on paysso.et.")}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!closed && offered.length > 0 && (
        <BottomButton busy={busy} disabled={!tier} onClick={start} track="reserve">
          {!tier ? tx("Sold out") : onWebsiteOnly ? tx("Buy on paysso.et") : buttonLabel(quantity, total)}
        </BottomButton>
      )}
    </>
  );
}

export default function EventPage({ eventId, session, onReserved }) {
  const { data, error, loading, reload } = useLoad(() => load(eventId), eventId);
  if (!data && loading) return <Loading />;
  if (!data) return <Failed error={error} onRetry={reload} />;
  return <Checkout event={data.event} tiers={data.tickets} freeMax={data.freeMax} session={session} onReserved={onReserved} />;
}
