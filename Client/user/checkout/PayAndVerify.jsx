import { useSiteLimits } from "@/lib/useSiteLimits";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Clock3 } from "lucide-react";
import { useCbeEnabled } from "@/lib/useCbeEnabled";
import { banksOf, usablePaymentMethods } from "@/lib/checkout";
import SendMoneyStep from "./SendMoneyStep";
import ReceiptStep from "./ReceiptStep";
import { useOrderPayment } from "./useOrderPayment";
import { tx } from "@/i18n";
import { eventPath } from "@/lib/eventLink";

function Expired({ eventId, eventName }) {
  const { holdMinutes } = useSiteLimits();
  return (
    <div className="space-y-3 rounded-3xl border border-red-500/30 bg-red-500/[0.06] p-5">
      <h2 className="text-base font-bold">{tx("This reservation has expired")}</h2>
      <p className="text-sm leading-relaxed text-gray-300">
        {tx("The {minutes} minutes ran out, so the tickets went back on sale. If you already sent money, contact the organizer.", { minutes: holdMinutes })}
      </p>
      <Link
        to={eventId ? eventPath({ _id: eventId, name: eventName }) : "/"}
        className="flex h-12 items-center justify-center rounded-2xl bg-[#FF7A00] text-sm font-black text-black"
      >
        {tx("Reserve again")}
      </Link>
    </div>
  );
}

export default function PayAndVerify({ orderId, passedState, link, error, busy, onLinkChange, onVerify }) {
  const { order, remaining, methods, methodsLoading, methodsFailed, retryMethods } =
    useOrderPayment(orderId, passedState);
  const cbeEnabled = useCbeEnabled();
  const [chosenBank, setChosenBank] = useState("");
  const usable = usablePaymentMethods(methods, cbeEnabled);
  // A buyer may have paid by either bank, so CBE stays selectable for the
  // receipt even if the account list has not arrived.
  const available = banksOf(usable);
  const banks = available.length ? available : cbeEnabled ? ["Telebirr", "CBE"] : ["Telebirr"];
  const bank = banks.includes(chosenBank) ? chosenBank : banks[0];

  return (
    <div className="min-h-screen bg-[#121417] px-4 pb-32 pt-5 text-[#F4F4F5] md:pb-12">
      <div className="mx-auto w-full max-w-[460px] space-y-4 lg:max-w-[920px]">
        <div className="flex items-center justify-between gap-3">
          <Link to="/tickets_home" className="flex min-h-11 items-center gap-2 text-sm text-gray-400 hover:text-white">
            <ArrowLeft size={16} />
            {tx("My tickets")}
          </Link>
          {remaining && !remaining.expired && (
            <p className="flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/[0.08] px-3 py-1.5 text-[13px] font-semibold tabular-nums text-amber-300">
              <Clock3 size={14} />
              {tx("Held for")} {remaining.label}
            </p>
          )}
        </div>

        <h1 className="text-2xl font-black">{tx("Pay for your tickets")}</h1>

        {(order.tierName || order.eventName) && (
          <div className="rounded-2xl bg-white/[0.04] px-4 py-3">
            {order.tierName && (
              <p className="text-sm font-bold">
                {order.quantity ?? 1} × {order.tierName}
              </p>
            )}
            <p className="text-[13px] text-gray-400">{order.eventName}</p>
          </div>
        )}

        {remaining?.expired ? (
          <Expired eventId={order.eventId} eventName={order.eventName} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2 lg:items-start" data-private>
            <div data-section="send-money">
            <SendMoneyStep
              amount={order.totalAmount}
              methods={usable}
              banks={banks}
              bank={bank}
              onBankChange={setChosenBank}
              loading={methodsLoading}
              failed={methodsFailed}
              onRetry={retryMethods}
            />
            </div>
            <div data-section="receipt">
            <ReceiptStep
              isCbe={bank === "CBE"}
              value={link}
              error={error}
              busy={busy}
              onChange={onLinkChange}
              onSubmit={() => onVerify(bank === "CBE" ? "cbe" : "telebirr")}
            />
            </div>
          </div>
        )}

        <p className="text-center text-[13px] text-gray-500">
          {tx("Closed this page? Find it under My tickets, marked pending.")}
        </p>
      </div>
    </div>
  );
}
