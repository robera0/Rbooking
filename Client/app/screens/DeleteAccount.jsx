// Removing the account from inside the app. The password is asked for again.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { haptic } from "../platform.js";
import Page from "../ui/Page.jsx";

function useDelete(slot) {
  const { nav, forget } = useApp();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const remove = async (confirmTickets) => {
    if (busy || !password) return;
    setBusy(true);
    setProblem(null);
    try {
      await api("/api/app/me", { method: "DELETE", as: slot, body: { password, ...(confirmTickets && { confirmTickets }) } });
      haptic("success");
      forget(slot);
      nav.reset([{ name: "account" }]);
    } catch (failure) {
      haptic("error");
      setProblem({ message: failure.message, code: failure.body?.code });
      setBusy(false);
    }
  };
  const change = (value) => {
    setPassword(value);
    setProblem(null);
  };
  return { password, change, busy, problem, remove };
}

export default function DeleteAccount({ slot }) {
  const { password, change, busy, problem, remove } = useDelete(slot);
  const anyway = problem?.code === "TICKETS_AHEAD";
  return (
    <Page back>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          remove(anyway);
        }}
      >
        <h1>{tx("Delete account")}</h1>
        <p>{tx("Your account and your sign-in are removed for good. This cannot be undone.")}</p>
        {slot === "organizer" && <p>{tx("Your coming events are taken off sale.")}</p>}
        <div className="field">
          <label htmlFor="delete-password">{tx("Password")}</label>
          <input id="delete-password" type="password" autoComplete="current-password" className="input" value={password} onChange={(event) => change(event.target.value)} />
        </div>
        {problem && <p className="error" role="alert">{problem.message}</p>}
        <div className="bottom">
          <button type="submit" className="button destructive" disabled={busy || !password} aria-busy={busy}>
            {busy ? tx("Please wait…") : anyway ? tx("Delete anyway") : tx("Delete account")}
          </button>
        </div>
      </form>
    </Page>
  );
}
