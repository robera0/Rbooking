// The buyer's tickets: from the server, or as saved when it cannot be reached.
import { useCallback, useEffect, useState } from "react";
import { api, tokenFor } from "../api.js";
import { onOnline } from "../native/device.js";
import { isUnreachable, syncTickets } from "./syncTickets.js";
import { ticketStore } from "./tickets.js";

const fromSaved = (saved) =>
  saved ? { orders: saved.orders, seats: saved.seats, savedAt: saved.savedAt } : { orders: null, seats: {} };

/** Fetches and saves; nothing is kept if the account signs out meanwhile. */
export function refreshSaved(email) {
  const token = tokenFor("buyer");
  return syncTickets({ request: api, store: ticketStore, email, current: () => tokenFor("buyer") === token });
}

export function useTickets(email) {
  const [state, setState] = useState(() => ({ ...fromSaved(ticketStore.read(email)), loading: true }));

  const reload = useCallback(async () => {
    if (!email) return;
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    try {
      const fresh = await refreshSaved(email);
      if (fresh) setState({ ...fresh, loading: false, offline: false });
    } catch (error) {
      const saved = isUnreachable(error) ? ticketStore.read(email) : null;
      setState(saved ? { ...fromSaved(saved), loading: false, offline: true } : { orders: null, seats: {}, loading: false, error });
    }
  }, [email]);

  useEffect(() => {
    reload();
    return onOnline(reload);
  }, [reload]);

  return { ...state, reload };
}
