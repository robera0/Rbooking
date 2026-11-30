import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { TYPE_LABELS, formatBirr } from "./extrasLabels";

// Quantity inputs for each available extra with a live total. The server
// recalculates the price; this total is only a preview.
export default function ExtrasOrderForm({ extras, onSubmit, submitting }) {
  const [qty, setQty] = useState({});

  const lines = useMemo(
    () =>
      extras
        .map((e) => ({ ...e, quantity: Number(qty[e.type]) || 0 }))
        .filter((e) => e.quantity > 0),
    [extras, qty],
  );
  const total = lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  const invalid = extras.some((e) => {
    const q = Number(qty[e.type]);
    return qty[e.type] && (!Number.isInteger(q) || q < e.min || q > e.max);
  });

  const submit = (event) => {
    event.preventDefault();
    onSubmit(lines.map((l) => ({ type: l.type, quantity: l.quantity })));
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-white/[0.06] bg-[#1C1F22] p-4 sm:p-6">
      <h2 className="text-lg font-black uppercase tracking-tighter text-white">Order extras</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {extras.map((e) => (
          <label key={e.type} className="block rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
            <span className="block text-sm font-black uppercase tracking-tight text-white">{TYPE_LABELS[e.type]}</span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">
              {formatBirr(e.unitPrice)} {e.unit}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={e.min}
              max={e.max}
              step="1"
              value={qty[e.type] ?? ""}
              onChange={(ev) => setQty((q) => ({ ...q, [e.type]: ev.target.value }))}
              placeholder={`0 (max ${e.max})`}
              aria-label={`${TYPE_LABELS[e.type]} quantity`}
              className="mt-3 h-12 w-full rounded-xl border border-white/[0.08] bg-[#121417] px-3 text-base font-bold text-white placeholder:text-gray-600 focus:border-[#FF7A00]/50 focus:outline-none"
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
        <p className="text-sm text-gray-400">
          Total <span className="ml-2 text-xl font-black text-white">{formatBirr(total)}</span>
        </p>
        <button
          type="submit"
          disabled={submitting || lines.length === 0 || invalid}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#FF7A00] px-8 text-[11px] font-black uppercase tracking-widest text-white transition-colors hover:bg-white hover:text-[#FF7A00] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Place order
        </button>
      </div>
      {invalid ? (
        <p className="text-xs text-red-400">Quantities must be whole numbers within the shown limits.</p>
      ) : null}
    </form>
  );
}
