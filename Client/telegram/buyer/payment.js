// Paying into the organizer's account and having the receipt checked. Shared by
// the Telegram mini app and the phone app.
import { useEffect, useState } from "react";
import { banksOf, timeLeft, usablePaymentMethods } from "../../src/lib/checkout.js";
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { haptic } from "../tg.js";

const loadAccounts = async (eventId) => {
  const [details, banks] = await Promise.all([api(`/api/events/${eventId}`), api("/api/payment-banks")]);
  return usablePaymentMethods(details.event?.adminId?.paymentMethods, banks.cbe);
};

export function useCountdown(expiresAt) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return timeLeft(expiresAt, now);
}

/** The organizer's accounts, and the bank whose accounts are shown. */
export function usePayAccounts(eventId, bank) {
  const { data: methods, error, reload } = useLoad(() => loadAccounts(eventId), eventId);
  const banks = banksOf(methods ?? []);
  return { methods, banks, chosen: banks.includes(bank) ? bank : banks[0], waiting: !methods && !error, error, reload };
}

export function useReceiptCheck(order, bank, onPaid) {
  const [receipt, setReceipt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const check = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/ticket/${order._id}/verify`, {
        method: "POST",
        // A CBE link is recognised by the server even if the tab says Telebirr.
        body: { receiptUrl: receipt, bank: bank === "CBE" ? "cbe" : "telebirr" },
      });
      haptic("success");
      onPaid(order._id);
    } catch (failure) {
      haptic("error");
      setError(failure.message);
      setBusy(false);
    }
  };
  return { receipt, setReceipt, busy, error, check };
}
