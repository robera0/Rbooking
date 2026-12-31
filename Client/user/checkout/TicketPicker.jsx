import { Minus, Plus } from "lucide-react";
import {
  clampQuantity,
  formatBirr,
  isTierSoldOut,
  maxQuantity,
} from "@/lib/checkout";
import { tx } from "@/i18n";

// Only worth telling buyers how many are left when it is getting low.
const LOW_STOCK = 20;

const stepButton =
  "flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30";

function Stepper({ tier, quantity, onChange }) {
  return (
    <div data-repeat className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        aria-label={tx("One ticket less")}
        disabled={quantity <= 1}
        onClick={() => onChange(quantity - 1)}
        className={stepButton}
      >
        <Minus size={16} />
      </button>
      <input
        aria-label={tx("Number of tickets")}
        inputMode="numeric"
        value={quantity}
        onChange={(e) => onChange(clampQuantity(e.target.value, tier))}
        onFocus={(e) => e.target.select()}
        className="h-11 w-10 bg-transparent text-center text-base font-bold outline-none"
      />
      <button
        type="button"
        aria-label={tx("One ticket more")}
        disabled={quantity >= maxQuantity(tier)}
        onClick={() => onChange(quantity + 1)}
        className={stepButton}
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

function TierRow({ tier, selected, soldOut, ended, accent, showAvailability, quantity, onSelect, onQuantity }) {
  const left = tier.availableQuantity ?? 0;
  const active = selected && !soldOut;
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 lg:py-2 ${
        soldOut
          ? "border-white/[0.05] opacity-60"
          : active
            ? "bg-white/[0.04]"
            : "border-white/[0.08]"
      }`}
      style={active ? { borderColor: accent } : undefined}
    >
      <button
        type="button"
        disabled={soldOut}
        aria-pressed={active}
        data-step="tier_pick"
        data-track="ticket-type"
        onClick={onSelect}
        className="min-h-11 min-w-0 flex-1 text-left disabled:cursor-not-allowed"
      >
        <span className="block truncate text-sm font-bold text-white">
          {tier.name}
        </span>
        <span className="block text-[13px] text-gray-400">
          <span className={soldOut ? "line-through" : ""}>
            {formatBirr(tier.price)}
          </span>
          {!soldOut && showAvailability && left <= LOW_STOCK && ` · ${tx("{count} left", { count: left })}`}
        </span>
      </button>
      {soldOut ? (
        <span className="shrink-0 text-[13px] font-semibold text-red-400">
          {ended ? tx("Ended") : tx("Sold out")}
        </span>
      ) : active ? (
        <Stepper tier={tier} quantity={quantity} onChange={onQuantity} />
      ) : (
        <button
          type="button"
          onClick={onSelect}
          data-step="tier_pick"
          data-track="select-ticket"
          className="h-11 shrink-0 rounded-xl border border-white/15 px-4 text-[13px] font-semibold text-gray-200 transition hover:bg-white/10"
        >
          {tx("Select")}
        </button>
      )}
    </div>
  );
}

export default function TicketPicker({ tiers, selectedId, closed, ...rowProps }) {
  if (tiers.length === 0) {
    return <p className="text-sm text-gray-400">{tx("No tickets are on sale.")}</p>;
  }
  return (
    <div className="space-y-2">
      {tiers.map((tier) => (
        <TierRow
          key={tier._id}
          tier={tier}
          selected={tier._id === selectedId}
          soldOut={closed || isTierSoldOut(tier)}
          {...rowProps}
          onSelect={() => rowProps.onSelect(tier._id)}
        />
      ))}
    </div>
  );
}
