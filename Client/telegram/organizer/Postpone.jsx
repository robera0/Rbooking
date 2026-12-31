import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { datePartsFromEvent, endBeforeStart } from "../../src/lib/eventForm.js";
import { api } from "../api.js";
import { forgetLoad } from "../useLoad.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { focusField } from "../ui/Field.jsx";
import { withDates } from "./eventModel.js";
import { postponeEvent } from "./saveEvent.js";
import { useAction } from "./useAction.js";
import DateFields from "./DateFields.jsx";

const problemsWith = (parts) => {
  if (!parts.startD || !parts.startT) return { start: tx("Pick a start date and time") };
  if (!parts.endD || !parts.endT) return { end: tx("Set when the event ends") };
  return endBeforeStart(parts) ? { end: tx("The end must be after the start") } : {};
};

export default function Postpone({ event, onSaved }) {
  const [parts, setParts] = useState({ startD: "", startT: "", endD: "", endT: "", endAuto: true });
  const [dateTbd, setDateTbd] = useState(false);
  const [errors, setErrors] = useState({});
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();

  const postpone = () => {
    const found = dateTbd ? {} : problemsWith(parts);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) return focusField(`f-${first}`);
    if (!asking) return setAsking(true);
    run(async () => {
      // With no new date the old one is kept.
      const saved = await postponeEvent(api, event, dateTbd ? datePartsFromEvent(event.dates) : parts, dateTbd);
      forgetLoad("org-events");
      onSaved(saved);
    });
  };

  return (
    <>
      <h1>{tx("Postpone")}</h1>
      <p className="muted">{event.name}</p>
      <div className="segments">
        {[
          [false, tx("New date")],
          [true, tx("Date to be announced")],
        ].map(([value, label]) => (
          <button key={String(value)} type="button" aria-pressed={dateTbd === value} onClick={() => {
              setDateTbd(value);
              setAsking(false);
            }}>
            {label}
          </button>
        ))}
      </div>
      {!dateTbd && <DateFields form={parts} errors={errors} fromToday onChange={(patch) => {
        setParts(withDates(parts, patch));
        setAsking(false);
      }} />}
      <p className="notice">{tx("Ticket holders are told. Their tickets stay valid.")}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <BottomButton busy={busy} onClick={postpone}>
        {asking ? tx("Tap again to postpone") : tx("Postpone")}
      </BottomButton>
    </>
  );
}
