// The amount and the account to send it to, then the receipt. The checking is
// the Telegram app's own (telegram/buyer/payment.js).
import { useEffect, useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { formatBirr, methodsFor, receiverLabel } from "../../src/lib/checkout.js";
import { CopyButton } from "../../telegram/buyer/Pay.jsx";
import { useCountdown, usePayAccounts, useReceiptCheck } from "../../telegram/buyer/payment.js";
import { useOrder } from "../../telegram/buyer/useOrder.js";
import { Failed } from "../../telegram/ui/States.jsx";
import { useApp } from "../context.js";
import { refreshSaved } from "../offline/useTickets.js";
import Page from "../ui/Page.jsx";
import Skeleton from "../ui/Skeleton.jsx";

function Accounts({ accounts, onBank }) {
  const { methods, banks, chosen, error, reload } = accounts;
  if (error) return <Failed error={error} onRetry={reload} />;
  if (!methods) return <Skeleton blocks={[[70]]} />;
  if (!methods.length) return <p className="quiet">{tx("The organizer hasn't set up a payment account yet. Please contact them.")}</p>;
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
      {methodsFor(methods, chosen).map((method) => (
        <div key={method.accountNumber} className="account" data-private>
          <p>
            <strong className="number">{method.accountNumber}</strong>
            <small>
              {chosen}, {receiverLabel(method)}
            </small>
          </p>
          <CopyButton value={method.accountNumber} />
        </div>
      ))}
    </>
  );
}

function Receipt({ order, onPaid }) {
  const [bank, setBank] = useState("");
  const accounts = usePayAccounts(order.ticketId.eventId._id, bank);
  // The bank shown, not only a pressed one: an organizer may take CBE alone.
  const { receipt, setReceipt, busy, error, check } = useReceiptCheck(order, accounts.chosen, onPaid);
  return (
    <>
      <h2>{tx("Send it to")}</h2>
      <Accounts accounts={accounts} onBank={setBank} />
      <h2>
        <label htmlFor="receipt">{tx("Then paste your receipt")}</label>
      </h2>
      <input id="receipt" name="receipt" className="input" autoCapitalize="off" autoCorrect="off" value={receipt} placeholder={tx("Receipt link or number")} aria-invalid={Boolean(error)} onChange={(change) => setReceipt(change.target.value)} />
      <p className="quiet">{tx("It is in the SMS you get after paying.")}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="bottom">
        <button type="button" className="button" data-track="verify-receipt" disabled={busy || !receipt.trim() || accounts.waiting} aria-busy={busy} onClick={check}>
          {busy ? tx("Please wait…") : tx("Check my payment")}
        </button>
      </div>
    </>
  );
}

function Order({ order, onPaid }) {
  const { nav } = useApp();
  const remaining = useCountdown(order.expiresAt);
  const event = order.ticketId?.eventId;
  if (remaining?.expired) {
    return (
      <div className="state">
        <h2>{tx("This reservation has expired")}</h2>
        <p className="muted">{tx("The time ran out, so the tickets went back on sale. If you already sent money, contact the organizer.")}</p>
        <button type="button" className="button" onClick={() => nav.replace({ name: "event", eventId: event._id })}>
          {tx("Reserve again")}
        </button>
      </div>
    );
  }
  return (
    <>
      <p className="quiet">
        {order.quantity} × {order.ticketId?.name}, {event?.name}
      </p>
      <h1 className="amount">{formatBirr(order.totalAmount)}</h1>
      {remaining && <p className="quiet held">{tx("Held for {time}", { time: remaining.label })}</p>}
      <Receipt order={order} onPaid={onPaid} />
    </>
  );
}

export default function Pay({ orderId }) {
  const { session, nav } = useApp();
  const { data: order, error, loading, reload } = useOrder(orderId);
  const onPaid = () => {
    refreshSaved(session.buyer.me.email).catch(() => {});
    nav.replace({ name: "ticket", orderId });
  };
  // Paid on the website in the meantime: show the ticket.
  useEffect(() => {
    if (order?.status === "paid") nav.replace({ name: "ticket", orderId });
  }, [order?.status, orderId, nav.replace]);

  return (
    <Page back title={tx("Pay")}>
      {loading && !order && <Skeleton blocks={[[18, "60%"], [56, "50%"], [70], [52]]} />}
      {error && <Failed error={error} onRetry={reload} />}
      {!loading && !error && !order && (
        <div className="state">
          <h2>{tx("This order is no longer open")}</h2>
          <p className="muted">{tx("It may have expired. Please book again.")}</p>
        </div>
      )}
      {order && order.status !== "paid" && <Order order={order} onPaid={onPaid} />}
    </Page>
  );
}
