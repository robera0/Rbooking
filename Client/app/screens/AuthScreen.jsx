// Signing in and creating an account, for buyers and organizers.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { haptic, openLink } from "../platform.js";
import Page from "../ui/Page.jsx";

const email = () => ["email", tx("Email"), { type: "email", autoComplete: "username", inputMode: "email", autoCapitalize: "off", placeholder: "name@example.com" }];
const password = (autoComplete, hint) => ["password", tx("Password"), { type: "password", autoComplete, placeholder: hint }];
const fresh = () => password("new-password", tx("8 characters or more"));

const FORMS = {
  "signin:buyer": () => ({ title: tx("Sign in"), path: "/api/app/login", fields: [email(), password("current-password")], submit: tx("Sign in") }),
  "signin:organizer": () => ({ title: tx("Organizer sign in"), path: "/api/app/login", fields: [email(), password("current-password")], submit: tx("Sign in") }),
  "signup:buyer": () => ({
    title: tx("Create account"),
    path: "/api/app/register",
    fields: [["fullname", tx("Your name"), { autoComplete: "name" }], email(), fresh()],
    submit: tx("Create account"),
  }),
  "signup:organizer": () => ({
    title: tx("Create organizer account"),
    path: "/api/app/register-organizer",
    fields: [
      ["organizationName", tx("Organizer name"), { maxLength: 80, autoComplete: "organization" }],
      ["firstName", tx("First name"), { maxLength: 60, autoComplete: "given-name" }],
      ["lastName", tx("Last name"), { maxLength: 60, autoComplete: "family-name" }],
      ["phone", tx("Your phone"), { type: "tel", autoComplete: "tel", placeholder: "0911 234 567" }],
      email(),
      fresh(),
    ],
    submit: tx("Create account"),
  }),
};

function useSubmit(form, name, slot) {
  const { nav, signIn } = useApp();
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const complete = form.fields.every(([key]) => String(values[key] ?? "").trim());

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !complete) return;
    setBusy(true);
    setError("");
    try {
      const body = name === "signin" ? { ...values, slot } : values;
      const answer = await api(form.path, { method: "POST", body, as: "none" });
      haptic("success");
      signIn(slot, answer);
      // A buyer goes back to what they were doing.
      if (slot === "organizer") nav.reset([{ name: "orgEvents" }]);
      else nav.back();
    } catch (failure) {
      haptic("error");
      setError(failure.message);
      setBusy(false);
    }
  };
  return { values, setValues, busy, error, complete, submit };
}

export default function AuthScreen({ name, slot }) {
  const { nav, session } = useApp();
  const form = FORMS[`${name}:${slot}`]();
  const { values, setValues, busy, error, complete, submit } = useSubmit(form, name, slot);
  const signingIn = name === "signin";
  return (
    <Page back>
      <form onSubmit={submit} noValidate>
        <h1>{form.title}</h1>
        {form.fields.map(([key, label, extra]) => (
          <div key={key} className="field">
            <label htmlFor={`auth-${key}`}>{label}</label>
            <input id={`auth-${key}`} name={key} className="input" value={values[key] ?? ""} onChange={(change) => setValues({ ...values, [key]: change.target.value })} {...extra} />
          </div>
        ))}
        {error && <p className="error" role="alert">{error}</p>}
        {signingIn && (
          <button type="button" className="link" onClick={() => openLink(`${session.siteUrl}/forgot-password`)}>
            {tx("Forgot password")}
          </button>
        )}
        {signingIn && slot === "buyer" && <p className="quiet">{tx("Joined with Google? Use “Forgot password” to set a password first.")}</p>}
        <button type="button" className="link accent" onClick={() => nav.replace({ name: signingIn ? "signup" : "signin", slot })}>
          {signingIn ? tx("Create account") : tx("I already have an account")}
        </button>
        <div className="bottom">
          <button type="submit" className="button" disabled={busy || !complete} aria-busy={busy}>
            {busy ? tx("Please wait…") : form.submit}
          </button>
        </div>
      </form>
    </Page>
  );
}
