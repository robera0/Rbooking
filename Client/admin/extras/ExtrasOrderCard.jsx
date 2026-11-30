import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { STATUS_LABELS, STATUS_STYLES, TYPE_LABELS, formatBirr } from "./extrasLabels";
import { apiMessage, cancelAddonOrder, verifyAddonOrder } from "./extras.api";

const Field = ({ label, value }) => (
  <div className="flex items-center justify-between gap-3 text-sm">
    <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-gray-500">{label}</span>
    <span className="break-all text-right font-bold text-white">{value}</span>
  </div>
);

export default function ExtrasOrderCard({ order, eventId, defaultOpen = false }) {
  const queryClient = useQueryClient();
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");
  const pending = order.status === "pending_payment";

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["addonOrders", eventId] });

  const verify = useMutation({
    mutationFn: () => verifyAddonOrder(order._id, receipt),
    onSuccess: () => {
      toast.success("Payment confirmed. We'll take it from here.");
      refresh();
    },
    onError: (err) => setError(apiMessage(err, "We could not verify that receipt.")),
  });

  const cancel = useMutation({
    mutationFn: () => cancelAddonOrder(order._id),
    onSuccess: () => {
      toast.success("Order cancelled");
      refresh();
    },
    onError: (err) => toast.error(apiMessage(err)),
  });

  return (
    <li className="rounded-2xl border border-white/[0.06] bg-[#1C1F22] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-black text-white">
            {order.items.map((i) => `${TYPE_LABELS[i.type]} x ${i.quantity}`).join(", ")}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {new Date(order.createdAt).toLocaleString()} - {formatBirr(order.totalAmount)}
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${STATUS_STYLES[order.status]}`}
        >
          {STATUS_LABELS[order.status]}
        </span>
      </div>

      {pending ? (
        <details open={defaultOpen} className="mt-4 rounded-xl border border-[#FF7A00]/20 bg-[#FF7A00]/[0.04] p-4">
          <summary className="cursor-pointer text-[11px] font-black uppercase tracking-widest text-[#FF9A3D]">
            How to pay
          </summary>
          <div className="mt-3 space-y-2">
            <p className="text-xs text-gray-400">
              Send the exact amount by Telebirr, then paste the receipt link you receive.
            </p>
            <Field label="Amount" value={formatBirr(order.totalAmount)} />
            <Field label="Telebirr phone" value={order.payTo.telebirrPhone} />
            <Field label="Receiver name" value={order.payTo.receiverName} />
            <input
              type="text"
              value={receipt}
              onChange={(e) => {
                setReceipt(e.target.value);
                setError("");
              }}
              placeholder="Paste the Telebirr receipt link"
              aria-label="Receipt link"
              className="mt-2 h-12 w-full rounded-xl border border-white/[0.08] bg-[#121417] px-3 text-sm text-white placeholder:text-gray-600 focus:border-[#FF7A00]/50 focus:outline-none"
            />
            {error ? (
              <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300">
                {error}
              </p>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={!receipt.trim() || verify.isPending}
                onClick={() => verify.mutate()}
                className="inline-flex h-12 w-full shrink-0 items-center sm:flex-1 justify-center gap-2 rounded-full bg-[#FF7A00] text-[11px] font-black uppercase tracking-widest text-white hover:bg-white hover:text-[#FF7A00] disabled:opacity-50"
              >
                {verify.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Verify payment
              </button>
              <button
                type="button"
                disabled={cancel.isPending}
                onClick={() => window.confirm("Cancel this order?") && cancel.mutate()}
                className="h-12 shrink-0 rounded-full border border-white/10 px-6 text-[11px] font-black uppercase tracking-widest text-gray-400 hover:border-red-500/40 hover:text-red-400 disabled:opacity-50"
              >
                Cancel order
              </button>
            </div>
          </div>
        </details>
      ) : null}
    </li>
  );
}
