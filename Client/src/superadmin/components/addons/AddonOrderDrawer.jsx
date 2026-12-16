// Detail drawer for one add-on order, with the allowed status moves.

import { useState } from "react";
import toast from "react-hot-toast";
import Drawer from "../common/Drawer";
import StatusChip from "../common/StatusChip";
import {
  ADDON_NEXT_STATUS,
  ADDON_STATUS_LABELS,
} from "../../constants";
import { formatBirr } from "../../utils/format";
import { itemLabel } from "../../../lib/addonPackages";
import { setAddonOrderStatus } from "../../services/addons.service";

const MOVE_LABEL = {
  paid: "Mark as paid",
  in_progress: "Start work",
  delivered: "Mark delivered",
  cancelled: "Cancel order",
};

const Row = ({ label, children }) => (
  <div className="flex items-start justify-between gap-4 border-b border-white/[0.04] py-2.5 text-sm">
    <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-gray-500">{label}</span>
    <span className="min-w-0 break-words text-right font-medium text-white">{children || "-"}</span>
  </div>
);

export default function AddonOrderDrawer({ order, onClose, onChanged }) {
  const [busy, setBusy] = useState(false);

  const move = async (status) => {
    if (status === "cancelled" && !window.confirm("Cancel this order?")) return;
    setBusy(true);
    try {
      const updated = await setAddonOrderStatus(order.id, status);
      toast.success(`Order ${ADDON_STATUS_LABELS[status].toLowerCase()}`);
      onChanged(updated);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const moves = order ? ADDON_NEXT_STATUS[order.status] || [] : [];

  return (
    <Drawer
      open={Boolean(order)}
      onClose={onClose}
      title={order?.eventName || "Order"}
      subtitle={order ? `${formatBirr(order.totalAmount)} - ${order.organizer?.name || ""}` : ""}
      footer={
        moves.length ? (
          <div className="flex flex-wrap gap-2">
            {moves.map((status) => (
              <button
                key={status}
                type="button"
                disabled={busy}
                onClick={() => move(status)}
                className={`h-11 flex-1 rounded-full px-5 text-[11px] font-black uppercase tracking-widest transition-colors disabled:opacity-60 ${
                  status === "cancelled"
                    ? "border border-red-500/40 text-red-400 hover:bg-red-500/10"
                    : "bg-[#FF7A00] text-white hover:bg-white hover:text-[#FF7A00]"
                }`}
              >
                {MOVE_LABEL[status]}
              </button>
            ))}
          </div>
        ) : null
      }
    >
      {order ? (
        <div>
          <div className="mb-3">
            <StatusChip kind="addon" value={order.status} dot />
          </div>
          <Row label="Organizer">{order.organizer?.name}</Row>
          <Row label="Email">{order.organizer?.email}</Row>
          <Row label="Phone">{order.organizer?.phone}</Row>
          <Row label="Receipt no.">{order.referenceId}</Row>
          <Row label="Receipt link">
            {order.receiptUrl ? (
              <a href={order.receiptUrl} target="_blank" rel="noreferrer" className="text-[#FF9A3D] underline">
                Open
              </a>
            ) : null}
          </Row>
          <h3 className="mt-5 text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">Items</h3>
          <ul className="mt-2 space-y-2">
            {order.items.map((item) => (
              <li key={item.packageId || item.type} className="flex justify-between rounded-xl bg-white/[0.03] px-3 py-2.5 text-sm">
                <span className="text-white">
                  {itemLabel(item)}
                </span>
                <span className="text-gray-400">{formatBirr(item.subtotal)}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-5 text-[10px] font-black uppercase tracking-[0.2em] text-gray-500">History</h3>
          <ul className="mt-2 space-y-1.5 text-xs text-gray-400">
            {order.statusHistory.map((h, i) => (
              <li key={`${h.status}-${i}`}>
                {ADDON_STATUS_LABELS[h.status]} - {new Date(h.at).toLocaleString()}
                {h.note ? ` (${h.note})` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Drawer>
  );
}
