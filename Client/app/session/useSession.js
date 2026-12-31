// The signed-in accounts: read from secure storage at start, checked with the
// server when it can be reached, and removed when it says they ended.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, setTokens, whenSignedOut } from "../api.js";
import { forgetLoad } from "../../telegram/useLoad.js";
import { ticketStore } from "../offline/tickets.js";
import { refreshSaved } from "../offline/useTickets.js";
import { sessionStorage } from "./secureStore.js";
import { SLOTS, inMode, signedIn, signedOut, tokensOf } from "./sessionModel.js";

const forgetLists = () => ["org-events", "organizer"].forEach(forgetLoad);

function useStoredSession() {
  const [session, setSession] = useState(null);
  const latest = useRef(null);
  const commit = useCallback((next) => {
    latest.current = next;
    setTokens(tokensOf(next));
    setSession(next);
    // A phone that cannot save keeps the sign-in until the app closes.
    sessionStorage.save(next).catch(() => {});
    return next;
  }, []);
  return { session, latest, commit };
}

// What the person does about their accounts.
function useActions({ commit, latest, drop, setEnded }) {
  const signIn = useCallback(
    (slot, answer) => {
      // Another account's tickets never stay on the phone.
      if (slot === "buyer" && !ticketStore.read(answer.me.email)) ticketStore.clear();
      forgetLists();
      setEnded(false);
      commit(inMode(signedIn(latest.current, slot, answer), slot === "organizer" ? "organizer" : latest.current.mode));
      if (slot === "buyer") refreshSaved(answer.me.email).catch(() => {});
    },
    [commit, latest, setEnded],
  );

  const signOut = useCallback(
    (slot) => {
      // The token is read before it is dropped; an unreachable server lets it expire.
      api("/api/app/logout", { method: "POST", as: slot }).catch(() => {});
      drop(slot);
    },
    [drop],
  );

  const setMode = useCallback((mode) => commit(inMode(latest.current, mode)), [commit, latest]);
  return { signIn, signOut, setMode };
}

export function useSession() {
  const { session, latest, commit } = useStoredSession();
  const [ended, setEnded] = useState(false);

  const drop = useCallback(
    (slot) => {
      if (slot === "buyer") ticketStore.clear();
      forgetLists();
      commit(signedOut(latest.current, slot));
    },
    [commit, latest],
  );

  const refresh = useCallback(
    async (slot) => {
      const token = latest.current[slot]?.token;
      if (!token) return;
      try {
        const answer = await api("/api/app/me", { as: slot });
        // Signed out or in again while the answer was on its way.
        if (latest.current[slot]?.token !== token) return;
        commit(signedIn(latest.current, slot, { ...answer, token }));
        if (slot === "buyer") await refreshSaved(answer.me.email);
      } catch {
        // Offline: what was saved stands. A 401 is handled by whenSignedOut.
      }
    },
    [commit, latest],
  );

  useEffect(() => {
    whenSignedOut((slot) => {
      if (!latest.current?.[slot]) return;
      drop(slot);
      setEnded(true);
    });
    sessionStorage.load().then((stored) => {
      if (!stored.buyer) ticketStore.clear();
      commit(stored);
      SLOTS.forEach(refresh);
    });
  }, [commit, drop, latest, refresh]);

  const actions = useActions({ commit, latest, drop, setEnded });
  const dismissEnded = useCallback(() => setEnded(false), []);

  return { session, ended, dismissEnded, forget: drop, ...actions };
}
