// Add-ons tab: settings card + orders list.
// GET /settings, PATCH /settings/addons, GET /addon-orders, PATCH /addon-orders/:id/status.

import { useCallback, useEffect, useState } from "react";
import { Package } from "lucide-react";
import useDebounce from "../hooks/useDebounce";
import SearchBar from "../components/common/SearchBar";
import FilterChips from "../components/common/FilterChips";
import EmptyState from "../components/common/EmptyState";
import StatusChip from "../components/common/StatusChip";
import AddonSettingsCard from "../components/addons/AddonSettingsCard";
import AddonOrderDrawer from "../components/addons/AddonOrderDrawer";
import { ADDON_STATUS_LABELS, ADDON_TYPE_LABELS } from "../constants";
import { formatBirr } from "../utils/format";
import { getAddonOrder, getAddonOrders } from "../services/addons.service";

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  ...Object.entries(ADDON_STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

export default function AddonsPage() {
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ orders: [], meta: { page: 1, pages: 1, total: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const debounced = useDebounce(query, 300);

  useEffect(() => setPage(1), [status, debounced]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getAddonOrders({ status, search: debounced, page }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, debounced, page]);

  useEffect(() => {
    load();
  }, [load]);

  const open = async (order) => {
    setSelected(order);
    try {
      setSelected(await getAddonOrder(order.id));
    } catch {
      /* keep the list row data */
    }
  };

  const onChanged = (updated) => {
    setSelected(updated);
    load();
  };

  return (
    <div className="space-y-6">
      <AddonSettingsCard />

      <div className="space-y-4">
        <h2 className="font-black uppercase tracking-tighter text-lg text-white">Add-on orders</h2>
        <SearchBar
          id="addon-search"
          value={query}
          onChange={setQuery}
          placeholder="Search by event name..."
          label="Search add-on orders by event name"
        />
        <FilterChips options={STATUS_OPTIONS} value={status} onChange={setStatus} ariaLabel="Order status" />

        {error ? (
          <p className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>
        ) : loading ? (
          <div className="h-40 animate-pulse rounded-[2rem] bg-[#1C1F22]" />
        ) : data.orders.length === 0 ? (
          <EmptyState icon={Package} title="No add-on orders" message="Orders show up here once organizers order extras." />
        ) : (
          <ul className="space-y-3">
            {data.orders.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  onClick={() => open(order)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#1C1F22] p-4 text-left transition-colors hover:border-[#FF7A00]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00]/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black uppercase tracking-tight text-white">{order.eventName}</p>
                    <p className="mt-1 truncate text-xs text-gray-500">
                      {order.organizer?.name || "Organizer"} -{" "}
                      {order.items.map((i) => `${ADDON_TYPE_LABELS[i.type]} x ${i.quantity}`).join(", ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-white">{formatBirr(order.totalAmount)}</span>
                    <StatusChip kind="addon" value={order.status} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}

        {data.meta.pages > 1 ? (
          <div className="flex items-center justify-center gap-3 text-xs text-gray-400">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-full border border-white/10 px-4 py-2 font-bold uppercase disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              Page {data.meta.page} of {data.meta.pages}
            </span>
            <button
              type="button"
              disabled={page >= data.meta.pages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-full border border-white/10 px-4 py-2 font-bold uppercase disabled:opacity-40"
            >
              Next
            </button>
          </div>
        ) : null}
      </div>

      <AddonOrderDrawer order={selected} onClose={() => setSelected(null)} onChanged={onChanged} />
    </div>
  );
}
