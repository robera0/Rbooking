// The organizer's own name, phone and payment accounts. An account from
// paysso.et is only shown: it is changed there.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { normalizeEthiopianPhone } from "../../src/lib/phone.js";
import { api } from "../api.js";
import { Field, focusField, inputProps } from "../ui/Field.jsx";
import { Failed, Loading } from "../ui/States.jsx";
import { useOrganizer } from "./organizerApi.js";
import PaymentAccounts from "./PaymentAccounts.jsx";

function Profile({ organizer }) {
  const [values, setValues] = useState({ organizationName: organizer.organizationName, phone: organizer.phone });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ busy: false, saved: false, failure: "" });
  const change = (name) => (event) => {
    setValues({ ...values, [name]: event.target.value });
    setState({ busy: false, saved: false, failure: "" });
  };
  const save = async (event) => {
    event.preventDefault();
    if (state.busy) return;
    const problems = {
      ...(values.organizationName.trim().length < 2 && { organizationName: tx("Enter an organizer name") }),
      ...(!normalizeEthiopianPhone(values.phone) && { phone: tx("Enter an Ethiopian mobile number, like 0911 234 567") }),
    };
    setErrors(problems);
    const first = Object.keys(problems)[0];
    if (first) return focusField(`f-${first}`);
    setState({ busy: true, saved: false, failure: "" });
    try {
      await api("/api/telegram/organizer", { method: "PATCH", body: values, as: "organizer" });
      setState({ busy: false, saved: true, failure: "" });
    } catch (failure) {
      setState({ busy: false, saved: false, failure: tx(failure.message) });
    }
  };
  return (
    <form onSubmit={save} noValidate>
      <Field id="f-organizationName" label={tx("Organizer name")} error={errors.organizationName}>
        <input
          {...inputProps("f-organizationName", errors.organizationName)}
          maxLength={80}
          placeholder={tx("e.g. {example}", { example: "Selam Events" })}
          value={values.organizationName}
          onChange={change("organizationName")}
        />
      </Field>
      <Field id="f-phone" label={tx("Your phone")} error={errors.phone}>
        <input {...inputProps("f-phone", errors.phone)} type="tel" autoComplete="tel" placeholder="0911 234 567" value={values.phone} onChange={change("phone")} />
      </Field>
      {state.failure && (
        <p className="error" role="alert">
          {state.failure}
        </p>
      )}
      <button type="submit" className="button secondary" disabled={state.busy} aria-busy={state.busy}>
        {state.busy ? tx("Please wait…") : state.saved ? tx("Saved") : tx("Save")}
      </button>
    </form>
  );
}

function Imported({ organizer }) {
  return (
    <>
      <div className="card">
        <strong>{organizer.organizationName}</strong>
        <span className="muted">{organizer.phone}</span>
      </div>
      <h2>{tx("Payment accounts")}</h2>
      {organizer.paymentMethods.map((account) => (
        <div key={`${account.provider}-${account.accountNumber}`} className="card">
          <strong>{account.provider}</strong>
          <span className="muted">
            {account.accountNumber} · {account.receiverName}
          </span>
          {!account.isActive && <span className="pill">{tx("Off")}</span>}
        </div>
      ))}
      <p className="notice">{tx("This account is from paysso.et. Change these details on paysso.et.")}</p>
    </>
  );
}

export default function Details() {
  const { data, error, loading, reload } = useOrganizer();
  if (!data && loading) return <Loading />;
  if (!data) return <Failed error={error} onRetry={reload} />;
  return (
    <>
      <h1>{tx("Organizer details")}</h1>
      {data.madeInTelegram ? (
        <>
          <Profile organizer={data} />
          <h2>{tx("Payment accounts")}</h2>
          <PaymentAccounts organizer={data} onSaved={() => {}} />
        </>
      ) : (
        <Imported organizer={data} />
      )}
    </>
  );
}
