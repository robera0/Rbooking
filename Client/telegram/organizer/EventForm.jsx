import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { Problem } from "../ui/Field.jsx";
import { emptyForm, formFromEvent, isChanged } from "./eventModel.js";
import { needsPayment } from "./eventRules.js";
import { useEventSave } from "./useEventSave.js";
import { useLeaveGuard } from "./useLeaveGuard.js";
import FormFields from "./FormFields.jsx";
import PaymentAccounts from "./PaymentAccounts.jsx";
import Approval from "./Approval.jsx";

// Asked for only when tickets cost money and there is nowhere to pay.
function PaymentNeeded({ organizer, error, onSaved }) {
  return (
    <section id="f-payment" tabIndex={-1}>
      <h2>{tx("Where buyers pay you")}</h2>
      {organizer.madeInTelegram ? (
        <PaymentAccounts organizer={organizer} onSaved={onSaved} />
      ) : (
        <p className="notice">{tx("Add a payment account on paysso.et before selling paid tickets.")}</p>
      )}
      <Problem id="f-payment" error={error} />
    </section>
  );
}

// "Waiting" is about an event already sent, not the one being written.
const forForm = (approval) => (approval?.state === "waiting" ? { ...approval, state: "none" } : approval);

export default function EventForm({ loaded, setGuard, onSaved }) {
  const { event, tickets } = loaded;
  const [initial] = useState(() => (event ? formFromEvent(event, tickets) : emptyForm()));
  const [form, setForm] = useState(initial);
  const [organizer, setOrganizer] = useState(loaded.organizer);
  const { save, busy, errors, failure, live } = useEventSave({
    form,
    event,
    payable: organizer.payable,
    onSaved: (saved) => {
      setGuard(null);
      onSaved(saved);
    },
  });
  useLeaveGuard(setGuard, isChanged(initial, form));
  const paid = needsPayment(form);
  const main = live ? "live" : "publish";

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate>
      <h1>{event ? tx("Edit event") : tx("Create event")}</h1>
      <FormFields form={form} errors={errors} isNew={!event} onChange={setForm} />
      {live && <p className="muted">{tx("Changing the date? Use “Postpone” so ticket holders are told.")}</p>}
      {paid && !organizer.payable && <PaymentNeeded organizer={organizer} error={errors.payment} onSaved={setOrganizer} />}
      {!live && <Approval approval={forForm(organizer.approval)} paid={paid} />}
      {failure && (
        <p id="f-failure" className="error" role="alert">
          {failure}
        </p>
      )}
      <BottomButton
        busy={busy === main}
        disabled={Boolean(busy)}
        onClick={() => save(main)}
        beside={
          !live && (
            <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => save("draft")}>
              {busy === "draft" ? tx("Please wait…") : tx("Save draft")}
            </button>
          )
        }
      >
        {live ? tx("Save changes") : tx("Publish")}
      </BottomButton>
    </form>
  );
}
