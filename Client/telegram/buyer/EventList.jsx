import { useRef, useState } from "react";
import { CalendarDays, Search } from "lucide-react";
import Lights from "../../src/components/festive/Lights.jsx";
import Snow from "../../src/components/festive/Snow.jsx";
import { tx } from "../../src/i18n/index.js";
import { isEventSoldOut } from "../../src/lib/soldOut.js";
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { groupEvents, placeLabel, priceLabel, searchEvents, whenLabel } from "../lib/events.js";
import { Empty, Failed, Loading } from "../ui/States.jsx";
import Poster, { hasPicture } from "../ui/Poster.jsx";
import { IMAGE_WIDTH } from "../../src/lib/imageUrl.js";
import { useSearchStep } from "../../src/insights/useSearchStep.js";

// `feature`: the first event with a picture gets a large one.
function EventRow({ event, feature, cardRef, onOpen }) {
  const soldOut = isEventSoldOut(event);
  return (
    <button
      ref={cardRef}
      type="button"
      className={feature ? "card feature" : "card event-row"}
      onClick={() => onOpen(event._id)}
    >
      {feature ? <Poster event={event} width={IMAGE_WIDTH.card} className="wide" /> : <Poster event={event} />}
      <span className="text">
        <span className="when">{whenLabel(event)}</span>
        <strong>{event.name}</strong>
        <span className="muted">{placeLabel(event)}</span>
        <span className={soldOut ? "price sold-out" : "price"}>{soldOut ? tx("Sold out") : priceLabel(event.tickets)}</span>
      </span>
    </button>
  );
}

export default function EventList({ onOpen }) {
  const [query, setQuery] = useState("");
  // Where the Christmas snow settles.
  const firstRef = useRef(null);
  const { data, error, loading, reload } = useLoad(() => api("/api/events"), "events", { remember: true });

  const found = data ? searchEvents(data.events, query).length : 0;
  useSearchStep(query, found, Boolean(data));

  if (!data && loading) return <Loading rows={4} />;
  if (!data) return <Failed error={error} onRetry={reload} />;

  const groups = groupEvents(searchEvents(data.events, query));
  const first = groups[0]?.events[0];
  return (
    <>
      <Lights className="festive-full" />
      <div className="search">
        <Search size={20} aria-hidden="true" />
        <input
          type="search"
          className="input"
          value={query}
          onChange={(change) => setQuery(change.target.value)}
          placeholder={tx("Search events or places")}
          aria-label={tx("Search events or places")}
        />
      </div>
      {groups.length === 0 && (
        <Empty
          icon={query.trim() ? Search : CalendarDays}
          title={query.trim() ? tx("No events match your search") : tx("No events yet")}
          text={query.trim() ? "" : tx("New events will show up here.")}
        />
      )}
      {groups.map((group) => (
        <section key={group.title}>
          <h2>{group.title}</h2>
          {group.events.map((event) => (
            <EventRow
              key={event._id}
              event={event}
              feature={event === first && hasPicture(event)}
              cardRef={event === first ? firstRef : undefined}
              onOpen={onOpen}
            />
          ))}
        </section>
      ))}
      <Snow cardRef={firstRef} />
    </>
  );
}
