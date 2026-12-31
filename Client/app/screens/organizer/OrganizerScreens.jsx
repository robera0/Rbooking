// The Telegram app's organizer screens, inside the app's frame.
import { useState } from "react";
import { tx } from "../../../src/i18n/index.js";
import Details from "../../../telegram/organizer/Details.jsx";
import EventEditor from "../../../telegram/organizer/EventEditor.jsx";
import Events from "../../../telegram/organizer/Events.jsx";
import Postpone from "../../../telegram/organizer/Postpone.jsx";
import Scan from "../../../telegram/organizer/Scan.jsx";
import { useApp } from "../../context.js";
import Page from "../../ui/Page.jsx";
import PullRefresh from "../../ui/PullRefresh.jsx";

export function OrgEvents() {
  const { nav } = useApp();
  // Drawing the list again asks for it again.
  const [round, setRound] = useState(0);
  return (
    <Page memory="orgEvents" className="org-list">
      <PullRefresh onRefresh={() => setRound(round + 1)} />
      <h1 className="title">{tx("Your events")}</h1>
      <Events key={round} onOpen={(event) => nav.go({ name: "sales", event })} onCreate={() => nav.go({ name: "eventForm" })} />
    </Page>
  );
}

export function ScanTickets() {
  return (
    <Page className="scan-page">
      <Scan />
    </Page>
  );
}

export function EventForm({ eventId }) {
  const { nav } = useApp();
  // After a save: the event's own page, with the list behind it.
  const onSaved = (event) => nav.reset([{ name: "orgEvents" }, { name: "sales", event }]);
  return (
    <Page back>
      <EventEditor eventId={eventId} setGuard={nav.setGuard} onSaved={onSaved} />
    </Page>
  );
}

export function PostponeEvent({ event }) {
  const { nav } = useApp();
  return (
    <Page back>
      <Postpone event={event} onSaved={(saved) => nav.reset([{ name: "orgEvents" }, { name: "sales", event: saved }])} />
    </Page>
  );
}

export function OrganizerDetails() {
  return (
    <Page back>
      <Details />
    </Page>
  );
}
