import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { eventService } from "@/Context/ApiEvent";
import { errorText, useClubAction } from "@/lib/clubApi";
import { formatBirr } from "@/lib/checkout";
import { normalizeEthiopianPhone } from "@/lib/phone";
import { tx } from "@/i18n";

const field = "h-12 w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 text-base outline-none focus:border-[#FF7A00]";

export default function BookingForm({ clubId, night, table, holdMinutes }) {
  const { user } = eventService();
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [party, setParty] = useState(2);
  const [error, setError] = useState("");
  const reserve = useClubAction((api, body) => api.post(`/api/clubs/${clubId}/reservations`, body), {
    onSuccess: (reservation) => navigate(`/club/rsvp/ticket?r=${reservation._id}`),
    onError: (err) => setError(errorText(err, tx("Couldn’t reserve the table. Try again."))),
  });
  const guests = Math.min(party, table?.capacity ?? party);

  const submit = (e) => {
    e.preventDefault();
    if (!user) return navigate("/login", { state: { from: location } });
    const mobile = normalizeEthiopianPhone(phone);
    if (name.trim().length < 2) return setError(tx("Enter the name for the reservation."));
    if (!mobile) return setError(tx("Enter a valid mobile number, like 0911 234 567."));
    setError("");
    toast.dismiss();
    return reserve.mutate({ tableId: table._id, night, partySize: guests, phone: mobile, guestName: name.trim() });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-3xl border border-white/[0.08] bg-[#0e0f11] p-5">
      <h2 className="text-base font-bold">{table ? table.name : tx("Choose a table")}</h2>
      {table && (
        <>
          <label className="block text-[12px] text-gray-400">
            {tx("Name for the reservation")}
            <input className={`${field} mt-1 text-white`} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block text-[12px] text-gray-400">
            {tx("Your phone number")}
            <input className={`${field} mt-1 text-white`} type="tel" autoComplete="tel" placeholder="0911 234 567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label className="block text-[12px] text-gray-400">
            {tx("Guests")}
            <select className={`${field} mt-1 bg-[#0e0f11] text-white`} value={guests} onChange={(e) => setParty(Number(e.target.value))}>
              {Array.from({ length: table.capacity }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <div className="flex items-baseline justify-between border-t border-white/[0.08] pt-3">
            <span className="text-sm text-gray-400">{tx("To pay now")}</span>
            <span className="text-xl font-black">{formatBirr(table.price)}</span>
          </div>
          {table.price > 0 && (
            <p className="text-[12px] text-gray-500">
              {tx("Next you’ll see the account to send the money to. We hold the table for {minutes} minutes.", { minutes: holdMinutes })}
            </p>
          )}
        </>
      )}
      {error && <p role="alert" className="text-[13px] font-semibold text-red-400">{error}</p>}
      <button
        type="submit"
        disabled={!table || reserve.isPending}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#FF7A00] text-sm font-black text-black disabled:cursor-not-allowed disabled:opacity-40"
      >
        {reserve.isPending && <Loader2 size={18} className="animate-spin" />}
        {tx("Reserve table")}
      </button>
    </form>
  );
}
