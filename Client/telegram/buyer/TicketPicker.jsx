import { Minus, Plus } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { formatBirr, isTierSoldOut, maxQuantity } from "../../src/lib/checkout.js";

export default function TicketPicker({ tiers, tier, quantity, showAvailability, closed, onTier, onQuantity }) {
  return (
    <section data-section="tickets">
      <h2>{tx("Choose a ticket")}</h2>
      {tiers.map((option) => {
        const soldOut = isTierSoldOut(option);
        return (
          <button
            key={option._id}
            type="button"
            className="card tier"
            data-step="tier_pick"
            data-track="ticket-type"
            aria-pressed={option._id === tier?._id}
            disabled={soldOut || closed}
            onClick={() => onTier(option._id)}
          >
            <span className="mark" aria-hidden="true" />
            <span>
              <strong>{option.name}</strong>
              {soldOut && <span className="muted">{tx("Sold out")}</span>}
              {!soldOut && showAvailability && (
                <span className="muted">{tx("{count} left", { count: option.availableQuantity })}</span>
              )}
            </span>
            <strong>{formatBirr(option.price)}</strong>
          </button>
        );
      })}
      {tier && !closed && (
        <div className="row stepper">
          <span>{tx("How many?")}</span>
          <span className="row">
            <button type="button" aria-label={tx("One less")} disabled={quantity <= 1} onClick={() => onQuantity(quantity - 1)}>
              <Minus size={20} aria-hidden="true" />
            </button>
            <strong aria-live="polite">{quantity}</strong>
            <button
              type="button"
              aria-label={tx("One more")}
              disabled={quantity >= maxQuantity(tier)}
              onClick={() => onQuantity(quantity + 1)}
            >
              <Plus size={20} aria-hidden="true" />
            </button>
          </span>
        </div>
      )}
    </section>
  );
}
