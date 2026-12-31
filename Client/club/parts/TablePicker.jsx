import { Users } from "lucide-react";
import { bySection } from "@/lib/clubFormat";
import { formatBirr } from "@/lib/checkout";
import { tx } from "@/i18n";

function TableOption({ table, selected, onSelect }) {
  return (
    <button
      type="button"
      disabled={table.taken}
      aria-pressed={selected}
      onClick={() => onSelect(table._id)}
      className={`flex min-h-20 items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
        selected ? "border-[#FF7A00] bg-[#FF7A00]/[0.07]" : "border-white/[0.08] enabled:hover:border-white/25"
      }`}
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold">{table.name}</span>
        <span className="flex items-center gap-1 text-[13px] text-gray-400">
          <Users size={13} aria-hidden="true" /> {tx("Up to {count}", { count: table.capacity })}
        </span>
        {table.minSpend > 0 && (
          <span className="block text-[12px] text-gray-500">{tx("Minimum spend {amount}", { amount: formatBirr(table.minSpend) })}</span>
        )}
      </span>
      <span className={`shrink-0 text-sm font-black ${table.taken ? "text-red-400" : "text-white"}`}>
        {table.taken ? tx("Booked") : formatBirr(table.price)}
      </span>
    </button>
  );
}

export default function TablePicker({ tables, selectedId, onSelect }) {
  if (tables.length === 0) return <p className="text-sm text-gray-400">{tx("This club has no tables to reserve yet.")}</p>;
  return (
    <div className="space-y-6">
      {bySection(tables).map(({ section, tables: group }) => (
        <section key={section}>
          <h3 className="mb-2 text-[13px] font-semibold text-gray-400">{section}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {group.map((table) => (
              <TableOption key={table._id} table={table} selected={table._id === selectedId} onSelect={onSelect} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
