// The only thing asked before someone can run events: a name and a phone.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { normalizeEthiopianPhone } from "../../src/lib/phone.js";
import { api } from "../api.js";
import { haptic } from "../tg.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { Field, focusField, inputProps } from "../ui/Field.jsx";
import PhoneField from "../buyer/PhoneField.jsx";

export default function Organize({ session, onDone }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState(session.me.phone);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  const start = async (event) => {
    event?.preventDefault();
    if (busy) return;
    const problems = {
      ...(name.trim().length < 2 && { name: tx("Enter an organizer name") }),
      ...(!normalizeEthiopianPhone(phone) && { phone: tx("Enter an Ethiopian mobile number, like 0911 234 567") }),
    };
    setErrors(problems);
    setFailure("");
    if (problems.name) return focusField("f-organizer");
    if (problems.phone) return focusField("phone");
    setBusy(true);
    try {
      const result = await api("/api/telegram/organizer", { method: "POST", body: { organizationName: name, phone } });
      haptic("success");
      onDone(result);
    } catch (error) {
      haptic("error");
      setFailure(tx(error.message));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={start} noValidate>
      <h1>{tx("Organize events")}</h1>
      <p className="muted">{tx("Buyers see the organizer name on your events.")}</p>
      <Field id="f-organizer" label={tx("Organizer name")} error={errors.name}>
        <input {...inputProps("f-organizer", errors.name)} maxLength={80} placeholder={tx("e.g. {example}", { example: "Selam Events" })} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <PhoneField value={phone} error={errors.phone} onChange={setPhone} />
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      <button type="submit" hidden />
      <BottomButton busy={busy} onClick={start}>
        {tx("Start organizing")}
      </BottomButton>
    </form>
  );
}
