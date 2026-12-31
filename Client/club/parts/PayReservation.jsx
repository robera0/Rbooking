import { useEffect, useState } from "react";
import SendMoneyStep from "../../user/checkout/SendMoneyStep";
import ReceiptStep from "../../user/checkout/ReceiptStep";
import { errorText, useClubAction } from "@/lib/clubApi";
import { useCbeEnabled } from "@/lib/useCbeEnabled";
import { banksOf, timeLeft, usablePaymentMethods } from "@/lib/checkout";
import { tx } from "@/i18n";

export default function PayReservation({ reservation }) {
  const [link, setLink] = useState("");
  const [chosen, setBank] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const methods = usablePaymentMethods(reservation.club?.paymentMethods, useCbeEnabled());
  const banks = banksOf(methods);
  const bank = banks.includes(chosen) ? chosen : banks[0];
  const left = timeLeft(reservation.holdExpiresAt, now);
  const lapsed = reservation.status === "expired" || Boolean(left?.expired);
  const url = `/api/club-reservations/${reservation._id}`;
  const verify = useClubAction((api) => api.post(`${url}/verify`, { receiptUrl: link.trim(), bank: bank === "CBE" ? "cbe" : "telebirr" }));
  const cancel = useClubAction((api) => api.post(`${url}/cancel`));

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-300">
        {lapsed ? tx("The hold ran out. If you already paid, paste your receipt below.") : tx("Held for you: {time}", { time: left?.label ?? "" })}
      </p>
      <>
          <SendMoneyStep amount={reservation.amount} methods={methods} banks={banks} bank={bank} onBankChange={setBank} />
          <ReceiptStep
            isCbe={bank === "CBE"}
            value={link}
            error={verify.isError ? errorText(verify.error, tx("We couldn’t check the receipt. Try again.")) : ""}
            busy={verify.isPending}
            onChange={(value) => { setLink(value); verify.reset(); }}
            onSubmit={() => link.trim() && !verify.isPending && verify.mutate()}
          />
          {!lapsed && <button type="button" onClick={() => cancel.mutate()} disabled={cancel.isPending} className="min-h-11 text-[13px] font-semibold text-gray-400 hover:text-white">
            {tx("Cancel this reservation")}
          </button>}
      </>
    </div>
  );
}
