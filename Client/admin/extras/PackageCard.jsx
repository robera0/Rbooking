import { formatBirr } from "./extrasLabels";
import { priceLine, unitWords } from "@/lib/addonPackages";

// One package with its price and a quantity box (packs, for pack pricing).
export default function PackageCard({ pkg, value, onChange }) {
  const isPack = pkg.pricing.mode === "bundle";
  const quantity = Number(value);
  const valid =
    Number.isInteger(quantity) && quantity >= pkg.minQuantity && quantity <= pkg.maxQuantity;
  const line = valid ? priceLine(pkg, quantity) : null;
  const limits =
    pkg.minQuantity > 1 ? `${pkg.minQuantity} to ${pkg.maxQuantity}` : `max ${pkg.maxQuantity}`;

  return (
    <label className="block rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-black uppercase tracking-tight text-white">{pkg.name}</span>
        {pkg.badge ? (
          <span className="rounded-full bg-[#FF7A00] px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-black">
            {pkg.badge}
          </span>
        ) : null}
      </span>
      {pkg.description ? <span className="mt-1 block text-xs text-gray-400">{pkg.description}</span> : null}
      <span className="mt-1 block text-[11px] font-semibold text-[#FF9A3D]">{pkg.priceSummary}</span>
      <input
        type="number"
        inputMode="numeric"
        min="0"
        max={pkg.maxQuantity}
        step="1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`${isPack ? "How many packs" : "How many"} (${limits})`}
        aria-label={`${pkg.name} quantity`}
        className="mt-3 h-12 w-full rounded-xl border border-white/[0.08] bg-[#121417] px-3 text-base font-bold text-white placeholder:text-gray-600 focus:border-[#FF7A00]/50 focus:outline-none"
      />
      {line ? (
        <span className="mt-2 flex justify-between gap-3 text-xs text-gray-400">
          <span>
            {isPack
              ? `${quantity} pack${quantity === 1 ? "" : "s"} = ${line.units} ${unitWords(pkg.kind, line.units)}`
              : `${formatBirr(line.unitPrice)} each`}
          </span>
          <span className="font-bold text-white">{formatBirr(line.subtotal)}</span>
        </span>
      ) : null}
    </label>
  );
}
