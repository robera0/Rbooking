import { useState } from "react";
import { Loader2 } from "lucide-react";
import { formatBirr } from "./extrasLabels";
import { KIND_TITLES, buildOrder, unitWords } from "@/lib/addonPackages";
import PackageCard from "./PackageCard";

// Every package on offer, grouped by kind, with a live total. The server
// recalculates the price; this total is only a preview.
export default function ExtrasOrderForm({ packages, onSubmit, submitting }) {
  const [typed, setTyped] = useState({});
  const order = buildOrder(packages, typed);

  const submit = (event) => {
    event.preventDefault();
    onSubmit(order.items);
  };

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-white/[0.06] bg-[#1C1F22] p-4 sm:p-6">
      <h2 className="text-lg font-black uppercase tracking-tighter text-white">Order extras</h2>
      {Object.entries(KIND_TITLES).map(([kind, title]) => {
        const group = packages.filter((p) => p.kind === kind);
        if (!group.length) return null;
        return (
          <section key={kind} aria-label={title}>
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">{title}</h3>
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              {group.map((pkg) => (
                <PackageCard
                  key={pkg.id}
                  pkg={pkg}
                  value={typed[pkg.id] ?? ""}
                  onChange={(value) => setTyped((t) => ({ ...t, [pkg.id]: value }))}
                />
              ))}
            </div>
          </section>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
        <div>
          <p className="text-sm text-gray-400">
            Total <span className="ml-2 text-xl font-black text-white">{formatBirr(order.total)}</span>
          </p>
          {order.lines.length ? (
            <p className="mt-1 text-xs text-gray-500">
              {order.lines
                .map((l) => `${l.pkg.name}: ${l.units} ${unitWords(l.pkg.kind, l.units)}`)
                .join(" · ")}
            </p>
          ) : null}
        </div>
        <button
          type="submit"
          disabled={submitting || order.lines.length === 0 || order.invalid}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#FF7A00] px-8 text-[11px] font-black uppercase tracking-widest text-white transition-colors hover:bg-white hover:text-[#FF7A00] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Place order
        </button>
      </div>
      {order.invalid ? (
        <p role="alert" className="text-xs text-red-400">Quantities must be whole numbers within the shown limits.</p>
      ) : null}
    </form>
  );
}
