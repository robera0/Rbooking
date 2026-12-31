// The organizer's form, filled in once per ticket before it is reserved.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { firstGuestProblem } from "../../src/lib/registrationForm.js";
import { BottomButton } from "../ui/BottomButton.jsx";

const INPUT_TYPES = { phone: "tel", email: "email", number: "number" };

function Choices({ id, field, value, onChange }) {
  const many = field.type === "multiple";
  const picked = many ? (value ?? []) : value;
  const toggle = (option) =>
    onChange(many ? (picked.includes(option) ? picked.filter((o) => o !== option) : [...picked, option]) : option);
  return field.options.map((option) => (
    <label key={option} className="check">
      <input
        type={many ? "checkbox" : "radio"}
        name={id}
        checked={many ? picked.includes(option) : picked === option}
        onChange={() => toggle(option)}
      />
      {option}
    </label>
  ));
}

function Field({ id, field, value, error, onChange }) {
  const title = `${field.label}${field.required ? " *" : ""}`;
  if (field.type === "checkbox") {
    return (
      <div id={id} className="field">
        <label className="check">
          <input type="checkbox" checked={value === true} onChange={(change) => onChange(change.target.checked)} />
          {title}
        </label>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }
  const Control = field.type === "long" ? "textarea" : "input";
  const choice = field.type === "single" || field.type === "multiple";
  return (
    <fieldset id={id} className="field">
      <legend>{title}</legend>
      {choice ? (
        <Choices id={id} field={field} value={value} onChange={onChange} />
      ) : (
        <Control
          className="input"
          type={INPUT_TYPES[field.type] ?? "text"}
          aria-label={field.label}
          value={value ?? ""}
          onChange={(change) => onChange(change.target.value)}
        />
      )}
      {error && <p className="error">{error}</p>}
    </fieldset>
  );
}

export default function GuestForm({ fields, quantity, busy, error, onCancel, onDone }) {
  const [guests, setGuests] = useState([]);
  const [problem, setProblem] = useState(null);
  const people = Array.from({ length: quantity }, (_, index) => guests[index] ?? {});

  const change = (person, fieldId, value) => {
    setGuests(people.map((guest, index) => (index === person ? { ...guest, [fieldId]: value } : guest)));
    setProblem(null);
  };

  const submit = () => {
    const found = firstGuestProblem(fields, people, quantity);
    setProblem(found);
    if (found) return document.getElementById(`guest-${found.person - 1}-${found.fieldId}`)?.scrollIntoView({ block: "center" });
    onDone(people);
  };

  return (
    <>
      <button type="button" className="link accent" onClick={onCancel}>
        {tx("Change tickets")}
      </button>
      <h1>{tx("Guest details")}</h1>
      {people.map((guest, person) => (
        <section key={person}>
          {quantity > 1 && <h2>{tx("Person {number} of {total}", { number: person + 1, total: quantity })}</h2>}
          {fields.map((field) => (
            <Field
              key={field.id}
              id={`guest-${person}-${field.id}`}
              field={field}
              value={guest[field.id]}
              error={problem?.person === person + 1 && problem.fieldId === field.id ? problem.message : ""}
              onChange={(value) => change(person, field.id, value)}
            />
          ))}
        </section>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <BottomButton busy={busy} onClick={submit}>
        {tx("Continue")}
      </BottomButton>
    </>
  );
}
