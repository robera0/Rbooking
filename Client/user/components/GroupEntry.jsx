import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import api from "@/Context/api/api.config";
import { useQrWithLogo } from "@/lib/useQrWithLogo";
import { tx } from "@/i18n";

const download = (dataUrl, name) => {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

function SeatCard({ seat, total, orderNo }) {
  const src = useQrWithLogo(seat.qrCode);
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-[#9ca3af]">
        {tx("Person {number} of {total}", { number: seat.seat, total })}
      </p>
      <div className={`rounded-2xl bg-white p-3 ${seat.used ? "opacity-30" : ""}`}>
        <img data-entry-code src={src || seat.qrCode} alt={tx("Entry QR for person {number}", { number: seat.seat })} className="h-56 w-56 object-contain md:h-40 md:w-40" />
      </div>
      {seat.used ? (
        <p className="text-[11px] font-semibold text-yellow-400">{tx("Already used")}</p>
      ) : (
        <button
          type="button"
          onClick={() => download(src || seat.qrCode, `QR-${orderNo}-person-${seat.seat}.png`)}
          className="flex items-center gap-1.5 text-[11px] font-medium text-[#FF7A00] hover:text-white"
        >
          <Download size={12} /> {tx("Download to send")}
        </button>
      )}
    </div>
  );
}

// For an order with more than one ticket: one QR for the whole group (the
// children, unchanged) or a separate QR for each person.
export default function GroupEntry({ quantity, status, ticketId, orderNo, children }) {
  const [separate, setSeparate] = useState(false);
  const canSplit = quantity > 1 && status === "paid";
  const { data: seats, isError, isPending } = useQuery({
    queryKey: ["ticketSeats", ticketId],
    queryFn: async () => (await api.get(`/api/auth/tickets_home/${ticketId}/seats`)).data.seats || [],
    enabled: canSplit && separate,
    refetchInterval: 10000,
  });

  if (quantity <= 1) return children;

  const tab = (active) =>
    `flex-1 rounded-full px-3 py-2 text-[11px] font-bold ${active ? "bg-[#FF7A00] text-black" : "text-[#9ca3af]"}`;

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div className="flex items-center gap-2">
        <span className="rounded-lg bg-[#FF7A00] px-2 py-0.5 text-sm font-bold text-black">×{quantity}</span>
        <span className="text-[12px] text-[#9ca3af]">{tx("Admits {count} people", { count: quantity })}</span>
      </div>

      {canSplit && (
        <div className="flex w-full max-w-xs rounded-full border border-white/10 p-1">
          <button type="button" aria-pressed={!separate} className={tab(!separate)} onClick={() => setSeparate(false)}>
            {tx("Enter together")}
          </button>
          <button type="button" aria-pressed={separate} className={tab(separate)} onClick={() => setSeparate(true)}>
            {tx("Enter separately")}
          </button>
        </div>
      )}

      {!separate && children}
      {separate && isPending && <p className="text-[12px] text-[#6b7280]">{tx("Loading...")}</p>}
      {separate && isError && <p className="text-[12px] text-red-400">{tx("Could not load the separate codes. Try again.")}</p>}
      {separate &&
        (seats || []).map((seat) => (
          <SeatCard key={seat.seat} seat={seat} total={quantity} orderNo={orderNo} />
        ))}
    </div>
  );
}
