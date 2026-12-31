import { useState } from "react";
import toast from "react-hot-toast";
import { errorText, useClubAction, useOwnReservations } from "../src/lib/clubApi";
import { tonight } from "../src/lib/clubFormat";
import CheckInBox from "./club/CheckInBox";

const card = "rounded-2xl border border-white/[0.08] bg-[#1C1F22]";
const STATUS = { pending: "Not paid", expired: "Hold ran out", confirmed: "Confirmed", checked_in: "Arrived", cancelled: "Cancelled" };

function Figure({ label, value }) {
  return (
    <div className={`${card} p-4`}>
      <p className="text-xs text-gray-400">{label}</p>
      <p className="mt-1 text-2xl font-black text-white">{value}</p>
    </div>
  );
}

export default function ClubReservations() {
  const [night, setNight] = useState(tonight);
  const list = useOwnReservations(night);
  const cancel = useClubAction((api, id) => api.post(`/api/club-owner/reservations/${id}/cancel`), {
    onSuccess: () => toast.success("Reservation cancelled"),
    onError: (error) => toast.error(errorText(error, "Could not cancel")),
  });
  const confirmPaid = useClubAction((api, id) => api.post(`/api/club-owner/reservations/${id}/confirm`), {
    onSuccess: () => toast.success("Marked as paid"),
    onError: (error) => toast.error(errorText(error, "Could not mark as paid")),
  });
  const askPaid = (row) => {
    if (window.confirm(`Have you received ${row.amount.toLocaleString()} ETB from ${row.guestName} in your own account? This gives them the table.`)) confirmPaid.mutate(row._id);
  };
  const rows = list.data?.reservations ?? [];
  const totals = list.data?.totals;

  const askCancel = (row) => {
    const refund = row.status === "confirmed" && row.amount > 0 ? " They already paid, so arrange the refund with them." : "";
    if (window.confirm(`Cancel ${row.guestName}'s reservation?${refund}`)) cancel.mutate(row._id);
  };

  return (
    <div className="w-full space-y-5 pb-20 text-white">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-black">Reservations</h1>
        <label className="text-xs text-gray-400">
          Night
          <input type="date" value={night} onChange={(e) => setNight(e.target.value)} className="ml-2 h-11 rounded-xl border border-white/10 bg-[#121417] px-3 text-sm text-white [color-scheme:dark]" />
        </label>
      </div>
      <CheckInBox />
      {list.isError && <p className="text-sm text-red-300">{errorText(list.error, "Could not load reservations.")}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Reservations" value={totals?.reservations ?? "–"} />
        <Figure label="Guests expected" value={totals?.guests ?? "–"} />
        <Figure label="Arrived" value={totals?.arrived ?? "–"} />
        <Figure label="Paid to you (ETB)" value={totals ? totals.revenue.toLocaleString() : "–"} />
      </div>
      <div className={`${card} divide-y divide-white/[0.06]`}>
        {rows.length === 0 && <p className="p-6 text-sm text-gray-400">{list.isLoading ? "Loading" : "No reservations for this night."}</p>}
        {rows.map((row) => (
          <div key={row._id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-bold">{row.guestName} <span className="font-normal text-gray-400">· {row.tableName} · {row.partySize} guests</span></p>
              <p className="text-xs text-gray-400">
                <a href={`tel:${row.phone}`} className="underline">{row.phone}</a> · {row.reservationNo} · {row.amount.toLocaleString()} ETB
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-gray-300">{STATUS[row.status] ?? row.status}</span>
              {(row.status === "pending" || row.status === "expired") && row.amount > 0 && row.night >= tonight() && (
                <button type="button" onClick={() => askPaid(row)} className="min-h-11 rounded-xl border border-emerald-500/30 px-3 text-xs font-semibold text-emerald-300">
                  Mark as paid
                </button>
              )}
              {(row.status === "pending" || row.status === "confirmed") && (
                <button type="button" onClick={() => askCancel(row)} className="min-h-11 rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-300">
                  Cancel
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
