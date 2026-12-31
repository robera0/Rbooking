import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useMyReservations } from "@/lib/clubApi";
import { formatBirr } from "@/lib/checkout";
import { tonight } from "@/lib/clubFormat";
import { dateLocale, tx } from "@/i18n";
import PayReservation from "./parts/PayReservation";

const STATUS = {
  pending: ["Waiting for payment", "bg-amber-500/15 text-amber-300"],
  confirmed: ["Confirmed", "bg-emerald-500/15 text-emerald-300"],
  checked_in: ["Used", "bg-white/10 text-gray-300"],
  cancelled: ["Cancelled", "bg-red-500/15 text-red-300"],
  expired: ["Expired", "bg-white/10 text-gray-400"],
};

function Reservation({ reservation, open }) {
  const [label, tone] = STATUS[reservation.status] ?? STATUS.expired;
  return (
    <article className={`rounded-3xl border bg-[#0e0f11] p-4 sm:p-5 ${open ? "border-[#FF7A00]/50" : "border-white/[0.08]"}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{reservation.club?.name}</h2>
          <p className="text-[13px] text-gray-400">
            {new Date(`${reservation.night}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: "long", month: "long", day: "numeric" })}
          </p>
          <p className="text-[13px] text-gray-400">
            {[reservation.tableName, tx("{count} guests", { count: reservation.partySize }), formatBirr(reservation.amount)].join(" · ")}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${tone}`}>{tx(label)}</span>
      </div>
      {(reservation.status === "pending" || (reservation.status === "expired" && reservation.amount > 0 && reservation.night >= tonight())) && <div className="-mx-2 mt-4 sm:mx-0"><PayReservation reservation={reservation} /></div>}
      {reservation.status === "confirmed" && reservation.qrCode && (
        <div className="mt-4 text-center">
          <img data-entry-code src={reservation.qrCode} alt={tx("Reservation QR code")} className="mx-auto w-52 rounded-2xl bg-white p-2" />
          <p className="mt-2 font-mono text-sm">{reservation.reservationNo}</p>
          <p className="mt-1 text-[12px] text-gray-500">{tx("Show this at the door.")}</p>
        </div>
      )}
    </article>
  );
}

export default function MyReservations() {
  const [params] = useSearchParams();
  const mine = useMyReservations();
  const openId = params.get("r");
  // A new booking lands here from further down the club page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [openId]);
  const rows = [...(mine.data ?? [])].sort((a, b) => Number(b._id === openId) - Number(a._id === openId));
  return (
    <div className="mx-auto w-full max-w-xl px-5 pb-32 pt-6 text-white">
      <Link to="/club/rsvp" className="inline-flex h-11 items-center gap-2 text-sm font-semibold text-gray-400 hover:text-white">
        <ArrowLeft size={16} aria-hidden="true" /> {tx("All clubs")}
      </Link>
      <h1 className="mb-6 mt-2 text-2xl font-semibold">{tx("My reservations")}</h1>
      {mine.isLoading ? (
        <div className="h-48 animate-pulse rounded-3xl bg-white/[0.04]" />
      ) : mine.isError ? (
        <p className="text-sm text-gray-400">{tx("Sign in to see your reservations.")}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-400">{tx("You have no reservations yet.")}</p>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => <Reservation key={r._id} reservation={r} open={r._id === openId} />)}
        </div>
      )}
    </div>
  );
}
