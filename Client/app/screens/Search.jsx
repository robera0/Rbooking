import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { useSearchStep } from "../../src/insights/useSearchStep.js";
import { searchEvents } from "../../telegram/lib/events.js";
import { useLoad } from "../../telegram/useLoad.js";
import { Failed } from "../../telegram/ui/States.jsx";
import { api } from "../api.js";
import { useApp } from "../context.js";
import EventLine from "../events/EventLine.jsx";
import { datedEvents } from "../events/days.js";
import { BackButton } from "../ui/Page.jsx";
import Skeleton from "../ui/Skeleton.jsx";

// Kept while the app is open, so coming back from an event keeps the results.
let typed = "";

export default function Search() {
  const { nav } = useApp();
  const [query, setQuery] = useState(typed);
  const { data, error, loading, reload } = useLoad(() => api("/api/events"), "events", { remember: true });
  const events = datedEvents(data?.events).map((item) => item.event);
  const found = searchEvents(events, query);
  useSearchStep(query, found.length, Boolean(data));
  return (
    <>
      <header className="searchbar">
        <BackButton onClick={nav.back} />
        <input
          type="search"
          className="input"
          autoFocus={!typed}
          value={query}
          onChange={(change) => setQuery((typed = change.target.value))}
          placeholder={tx("Search events or places")}
          aria-label={tx("Search events or places")}
        />
      </header>
      <div className="scroll">
        <main className="listing">
          {!data && loading && <Skeleton blocks={[[76], [76], [76]]} />}
          {!data && !loading && <Failed error={error} onRetry={reload} />}
          {data && !found.length && <p className="quiet">{tx("No events match your search")}</p>}
          {found.map((event) => (
            <EventLine key={event._id} event={event} onOpen={() => nav.go({ name: "event", eventId: event._id })} />
          ))}
        </main>
      </div>
    </>
  );
}
