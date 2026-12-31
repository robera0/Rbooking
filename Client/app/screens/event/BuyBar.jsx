import { tx } from "../../../src/i18n/index.js";
import { formatBirr } from "../../../src/lib/checkout.js";

const label = ({ tier, onWebsiteOnly, total }) => {
  if (!tier) return tx("Sold out");
  if (onWebsiteOnly) return tx("Buy on paysso.et");
  return total === 0 ? tx("Get tickets") : tx("Buy tickets");
};

export default function BuyBar({ checkout, onBuy }) {
  const { tier, quantity, total, busy } = checkout;
  return (
    <div className="bottom buy">
      {tier && (
        <p>
          <b>{formatBirr(total)}</b>
          <small>
            {quantity > 1 ? tx("{count} {name} tickets", { count: quantity, name: tier.name }) : tx("1 {name} ticket", { name: tier.name })}
          </small>
        </p>
      )}
      <button type="button" className="button" data-track="reserve" disabled={!tier || busy} aria-busy={busy} onClick={onBuy}>
        {busy ? tx("Please wait…") : label(checkout)}
      </button>
    </div>
  );
}
