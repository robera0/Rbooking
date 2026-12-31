// The one scrolling page of the event form.
import { tx } from "../../src/i18n/index.js";
import { Field, inputProps } from "../ui/Field.jsx";
import { withDates } from "./eventModel.js";
import PhotoField from "./PhotoField.jsx";
import DateFields from "./DateFields.jsx";
import TicketRows from "./TicketRows.jsx";

const types = () => [
  ["generic", tx("Event")],
  ["concert", tx("Concert")],
  ["festival", tx("Festival")],
];

export default function FormFields({ form, errors, isNew, onChange }) {
  // Changes go onto the form as it is by then: a photo can take a while to
  // prepare, and must not undo what was typed in the meantime.
  const set = (patch) => onChange((current) => ({ ...current, ...patch }));
  const text = (name, field, label, extra) => (
    <Field id={`f-${field}`} label={label} error={errors[field]}>
      <input {...inputProps(`f-${field}`, errors[field])} value={form[name]} onChange={(e) => set({ [name]: e.target.value })} {...extra} />
    </Field>
  );
  return (
    <>
      <PhotoField photo={form.photo} stored={form.pictures[0]} error={errors.photo} onChange={(photo) => set({ photo })} />
      {isNew && (
        <div className="segments" role="group" aria-label={tx("Type")}>
          {types().map(([type, label]) => (
            <button key={type} type="button" aria-pressed={form.type === type} onClick={() => set({ type })}>
              {label}
            </button>
          ))}
        </div>
      )}
      {text("name", "name", tx("Event name"), { maxLength: 120, placeholder: tx("e.g. {example}", { example: "Addis Jazz Night" }) })}
      <DateFields form={form} errors={errors} disabled={form.dateTbd} fromToday={isNew} onChange={(patch) => onChange((current) => withDates(current, patch))} />
      {form.dateTbd && <p className="muted">{tx("The new date is to be announced. Use “Postpone” to set it.")}</p>}
      {text("venue", "venue", tx("Venue"), { maxLength: 120, placeholder: tx("e.g. {example}", { example: "Millennium Hall" }) })}
      {text("city", "city", tx("City"), { maxLength: 80, placeholder: tx("e.g. {example}", { example: "Addis Ababa" }) })}
      <Field id="f-description" label={tx("Description")}>
        <textarea
          {...inputProps("f-description")}
          rows={4}
          maxLength={5000}
          placeholder={tx("What will happen, who is performing, what to bring…")}
          value={form.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </Field>
      <TicketRows tickets={form.tickets} errors={errors} onChange={(tickets) => set({ tickets })} />
    </>
  );
}
