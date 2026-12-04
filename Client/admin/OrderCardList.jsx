import PaidToCell from "./PaidToCell";

// Orders as cards, for phones and tablets where the wide table hides columns.
export default function OrderCardList({ orders, isLoading, statusStyles, onOpen }) {
  if (isLoading) return <p className="py-8 text-center text-sm text-gray-500">Loading...</p>;
  if (orders.length === 0) {
    return <p className="py-10 text-center text-sm text-gray-500">No transactions found.</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {orders.map((txn, index) => {
        const user = Array.isArray(txn.user) ? txn.user[0] : txn.user;
        const status = txn.status?.toLowerCase() || "pending";
        return (
          <li key={txn._id || index} className="rounded-2xl border border-white/[0.08] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold text-white">
                  {txn.customerName || user?.fullName || user?.username || "Guest"}
                </p>
                {txn.phone && <p className="text-[12px] text-gray-400">{txn.phone}</p>}
              </div>
              <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase ${statusStyles[status] || statusStyles.pending}`}>
                {txn.status}
              </span>
            </div>
            <p className="mt-2 truncate text-sm text-gray-300">{txn.event?.name || "—"}</p>
            <p className="text-[12px] text-gray-500">
              {txn.ticket?.name || "General"} × {txn.quantity ?? 1}
            </p>
            <div className="mt-2 text-[11px] text-gray-400">
              <PaidToCell txn={txn} />
            </div>
            <div className="mt-3 flex items-center justify-between">
              <p className="font-black text-white">{Number(txn.totalAmount ?? 0).toLocaleString()} ETB</p>
              <button type="button" onClick={() => onOpen(txn)} className="min-h-10 rounded-full border border-white/10 px-5 text-[11px] font-black uppercase text-[#FF7A00]">
                View
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
