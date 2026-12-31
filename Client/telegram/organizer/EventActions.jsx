// What the organizer can do with one event from its page.
import { useState } from "react";
import { CalendarClock, CircleX, Pencil } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { forgetLoad } from "../useLoad.js";
import { haptic } from "../tg.js";
import { isCancelled } from "../lib/events.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import Item from "../ui/Item.jsx";
import { splitEvents } from "./events.js";
import { formFromEvent } from "./eventModel.js";
import { formProblems } from "./eventRules.js";
import { cancelEvent, publishEvent } from "./saveEvent.js";
import { fetchOrganizer } from "./organizerApi.js";
import { useAction } from "./useAction.js";

function Cancel({ onCancel, busy }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return <Item icon={CircleX} title={tx("Cancel event")} danger leads={false} onClick={() => setAsking(true)} />;
  }
  return (
    <div className="confirm">
      <p>{tx("Cancelling is final. Ticket sales stop and everyone with a ticket is told.")}</p>
      <div className="row">
        <button type="button" className="link danger" disabled={busy} onClick={onCancel}>
          {tx("Tap again to cancel the event")}
        </button>
        <button type="button" className="link" onClick={() => setAsking(false)}>
          {tx("Keep event")}
        </button>
      </div>
    </div>
  );
}

// `waiting`: Paysso has yet to answer, so publishing again would do nothing.
export default function EventActions({ event, waiting, withEdit = true, onEdit, onPostpone, onChanged }) {
  const { busy, error, run } = useAction();
  if (isCancelled(event)) return null;
  const draft = event.status === "draft";
  const upcoming = splitEvents([event]).current.length > 0;
  const changed = (next) => {
    haptic("success");
    forgetLoad("org-events");
    onChanged(next);
  };

  // Checked against what is stored now, with the same rules as the form.
  const publish = () =>
    run(async () => {
      const [details, organizer] = await Promise.all([api(`/api/events/${event._id}`), fetchOrganizer()]);
      const form = formFromEvent(details.event, details.tickets);
      const [problem] = formProblems(form, { mode: "publish", payable: organizer.payable });
      if (problem) throw new Error(problem.message);
      changed((await publishEvent(api, details.event)).event);
    });

  return (
    <>
      <div className="group actions">
        {withEdit && <Item icon={Pencil} title={tx("Edit event")} onClick={onEdit} />}
        {!draft && upcoming && (
          <>
            <Item icon={CalendarClock} title={tx("Postpone")} onClick={onPostpone} />
            <Cancel busy={busy} onCancel={() => run(async () => changed(await cancelEvent(api, event)))} />
          </>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {draft && !waiting && (
        <BottomButton busy={busy} onClick={publish}>
          {tx("Publish")}
        </BottomButton>
      )}
    </>
  );
}
