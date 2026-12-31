// Ticket rows. One kind is bought at a time, so only it has the stepper.
import { Minus, Plus } from "lucide-react";
import { tx } from "../../../src/i18n/index.js";
import { formatBirr, isTierSoldOut, maxQuantity } from "../../../src/lib/checkout.js";

function Stepper({ tier, quantity, onQuantity }) {
  return (
    <span className="step">
      <button type="button" aria-label={tx("One less")} disabled={quantity <= 1} onClick={() => onQuantity(quantity - 1)}>
        <Minus size={18} aria-hidden="true" />
      </button>
      <strong aria-live="polite">{quantity}</strong>
      <button type="button" className="more" aria-label={tx("One more")} disabled={quantity >= maxQuantity(tier)} onClick={() => onQuantity(quantity + 1)}>
        <Plus size={18} aria-hidden="true" />
      </button>
    </span>
  );
}

export default function Tiers({ checkout, showAvailability }) {
  const { offered, tier, quantity, closed, chooseTier, setWanted } = checkout;
  return (
    <section data-section="tickets" className="tiers">
      {offered.map((option) => {
        const soldOut = isTierSoldOut(option);
        const chosen = option._id === tier?._id && !closed;
        return (
          <div key={option._id} className="tier-row">
            <button type="button" className="tier-name" data-step="tier_pick" data-track="ticket-type" aria-pressed={chosen} disabled={soldOut || Boolean(closed)} onClick={() => chooseTier(option._id)}>
              {option.name}
              {soldOut && <small className="sold">{tx("Sold out")}</small>}
              {!soldOut && showAvailability && <small>{tx("{count} left", { count: option.availableQuantity })}</small>}
            </button>
            {chosen ? <Stepper tier={option} quantity={quantity} onQuantity={setWanted} /> : <span>{formatBirr(option.price)}</span>}
          </div>
        );
      })}
    </section>
  );
}
