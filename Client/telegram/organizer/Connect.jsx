// Signing in once to an existing Paysso account. The password goes straight to
// the server and is not kept.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { haptic, openLink } from "../tg.js";
import { BottomButton } from "../ui/BottomButton.jsx";

export default function Connect({ slot, siteUrl, onDone }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const organizer = slot === "organizer";
  const change = (name) => (event) => setForm({ ...form, [name]: event.target.value });

  const connect = async (event) => {
    event?.preventDefault();
    if (busy || !form.email.trim() || !form.password) return;
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/telegram/connect", { method: "POST", body: { slot, ...form } });
      haptic("success");
      onDone(result);
    } catch (failure) {
      haptic("error");
      setError(failure.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={connect}>
      <h1>{organizer ? tx("Connect your organizer account") : tx("Connect your Paysso account")}</h1>
      <p className="muted">
        {organizer
          ? tx("Sign in once with the account you use on paysso.et. After that, Telegram opens straight to your events.")
          : tx("Sign in once, and the tickets you bought on paysso.et appear here.")}
      </p>
      <div className="field">
        <label htmlFor="email">{tx("Email")}</label>
        <input id="email" name="email" type="email" autoComplete="username" placeholder="name@example.com" className="input" value={form.email} onChange={change("email")} />
      </div>
      <div className="field">
        <label htmlFor="password">{tx("Password")}</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        className="input"
        value={form.password}
        onChange={change("password")}
      />
      </div>
      <button type="button" className="link accent" onClick={() => openLink(`${siteUrl}/forgot-password`)}>
        {tx("Forgot password")}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="notice">
        {organizer
          ? tx("Only for an organizer account you already have on paysso.et.")
          : tx("Joined with Google? Use “Forgot password” to set a password first.")}
      </p>
      {/* So the keyboard's Enter key submits. */}
      <button type="submit" hidden />
      <BottomButton busy={busy} disabled={!form.email.trim() || !form.password} onClick={connect}>
        {tx("Connect account")}
      </BottomButton>
    </form>
  );
}
