import { useEffect, useState } from "react";
import { Check, Clock, Copy } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { formatBirr, methodsFor, receiverLabel } from "../../src/lib/checkout.js";
import { api } from "../api.js";
import { copyText } from "../lib/copyText.js";
import { openLink } from "../tg.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { Empty, Failed, Loading } from "../ui/States.jsx";
import { useOrder } from "./useOrder.js";
import { useCountdown, usePayAccounts, useReceiptCheck } from "./payment.js";

export function CopyButton({ value, what }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    // If it fails, the number stays on screen and can be selected by hand.
    setCopied(await copyText(String(value)));
  };
  return (
    <button type="button" className="pill-button" data-step="pay_copy" data-track="copy-payment" aria-label={what && tx("Copy {label}", { label: what.toLowerCase() })} onClick={copy}>
      {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
      {copied ? tx("Copied") : tx("Copy")}
    </button>
  );
}

function SendMoney({ amount, accounts, onBank }) {
  const { methods, banks, chosen, error, reload } = accounts;
  const isCbe = chosen === "CBE";
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!methods) return <Loading rows={1} />;
  return (
    <>
      {banks.length > 1 && (
        <div className="segments">
          {banks.map((name) => (
            <button key={name} type="button" aria-pressed={name === chosen} onClick={() => onBank(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <h2>{tx("1. Send the money")}</h2>
      <div className="card row">
        <span>
          <span className="muted">{tx("Amount")}</span>
          <strong className="number">{formatBirr(amount)}</strong>
        </span>
        <CopyButton value={amount} what={tx("Amount")} />
      </div>
      {methods.length === 0 && <p className="notice">{tx("The organizer hasn't set up a payment account yet. Please contact them.")}</p>}
      {methodsFor(methods, chosen).map((method) => (
        <div key={method.accountNumber} className="card row" data-private>
          <span>
            <span className="muted">{isCbe ? tx("CBE account") : tx("Telebirr number")}</span>
            <strong className="number">{method.accountNumber}</strong>
            <span className="muted">{receiverLabel(method)}</span>
          </span>
          <CopyButton value={method.accountNumber} what={isCbe ? tx("Bank account") : tx("Number")} />
        </div>
      ))}
    </>
  );
}

// "in_app": pay, then paste the receipt here.
function PayHere({ order, onPaid }) {
  const [bank, setBank] = useState("");
  const accounts = usePayAccounts(order.ticketId.eventId._id, bank);
  // The bank shown, not only a pressed one: an organizer may take CBE alone.
  const { receipt, setReceipt, busy, error, check } = useReceiptCheck(order, accounts.chosen, onPaid);
  const isCbe = accounts.chosen === "CBE";
  // Until the accounts are here, the receipt could be checked at the wrong bank.
  const canCheck = Boolean(receipt.trim()) && !accounts.waiting;

  return (
    <>
      <SendMoney amount={order.totalAmount} accounts={accounts} onBank={setBank} />
      <h2>
        <label htmlFor="receipt">{tx("2. Paste your receipt")}</label>
      </h2>
      <input
        id="receipt"
        name="receipt"
        className="input"
        value={receipt}
        placeholder={tx("Receipt link or number")}
        autoCapitalize="off"
        autoCorrect="off"
        aria-describedby="receipt-help"
        aria-invalid={Boolean(error)}
        onChange={(change) => setReceipt(change.target.value)}
        onKeyDown={(press) => press.key === "Enter" && !busy && canCheck && check()}
      />
      <p id="receipt-help" className="muted hint">
        {isCbe
          ? tx("Open your CBE transfer receipt, copy its link and paste it here.")
          : tx("Telebirr sends you an SMS after you pay. Copy the link in it and paste it here.")}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <BottomButton busy={busy} disabled={!canCheck} onClick={check} track="verify-receipt">
        {tx("Check my payment")}
      </BottomButton>
    </>
  );
}

// "website": the seats are held here, the money is paid on paysso.et.
function PayOnWebsite({ order, onCheck }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = async () => {
    setBusy(true);
    setError("");
    try {
      const { url } = await api("/api/telegram/checkout-link", { method: "POST", body: { orderId: order._id } });
      openLink(url);
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };
  return (
    <>
      <p className="notice">{tx("Your seats are held. Pay on paysso.et, then come back here for your ticket.")}</p>
      <button type="button" className="button secondary" onClick={onCheck}>
        {tx("I have paid")}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <BottomButton busy={busy} onClick={open} track="pay-on-website">
        {tx("Pay on paysso.et")}
      </BottomButton>
    </>
  );
}

function Order({ order, session, onPaid, onAgain, onCheck }) {
  const remaining = useCountdown(order.expiresAt);
  const event = order.ticketId?.eventId;
  if (remaining?.expired) {
    return (
      <Empty
        icon={Clock}
        title={tx("This reservation has expired")}
        text={tx("The time ran out, so the tickets went back on sale. If you already sent money, contact the organizer.")}
        action={
          <button type="button" className="button" onClick={() => onAgain(event._id)}>
            {tx("Reserve again")}
          </button>
        }
      />
    );
  }
  return (
    <>
      {remaining && (
        <p className="held">
          <Clock size={16} aria-hidden="true" />
          {tx("Held for {time}", { time: remaining.label })}
        </p>
      )}
      <h1>{tx("Pay {amount}", { amount: formatBirr(order.totalAmount) })}</h1>
      <p className="muted">
        {order.quantity} × {order.ticketId?.name}, {event?.name}
      </p>
      {session.paymentMode === "in_app" && <PayHere order={order} onPaid={onPaid} />}
      {session.paymentMode === "website" && <PayOnWebsite order={order} onCheck={onCheck} />}
      {session.paymentMode === "off" && (
        <p className="notice">{tx("Payment is not available in Telegram right now. Please pay on paysso.et.")}</p>
      )}
    </>
  );
}

export default function Pay({ orderId, session, onPaid, onAgain }) {
  const { data: order, error, loading, reload } = useOrder(orderId);
  // Paid on the website in the meantime: show the ticket.
  useEffect(() => {
    if (order?.status === "paid") onPaid(order._id);
  }, [order, onPaid]);

  if (loading && !order) return <Loading />;
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!order) {
    return <Empty title={tx("This order is no longer open")} text={tx("It may have expired. Please book again.")} />;
  }
  return <Order order={order} session={session} onPaid={onPaid} onAgain={onAgain} onCheck={reload} />;
}
