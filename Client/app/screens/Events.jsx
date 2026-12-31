// The week: a day strip, the chosen day's posters, then what comes after.
import { useState } from "react";
import { Search } from "lucide-react";
import logo from "../../public/P_logo.svg";
import { tx } from "../../src/i18n/index.js";
import { IMAGE_WIDTH } from "../../src/lib/imageUrl.js";
import { isEventSoldOut } from "../../src/lib/soldOut.js";
import { useLoad } from "../../telegram/useLoad.js";
import { Empty, Failed } from "../../telegram/ui/States.jsx";
import { api } from "../api.js";
import { useApp } from "../context.js";
import EventLine from "../events/EventLine.jsx";
import { chosenDay, datedEvents, dayMs, splitByDay, weekStrip } from "../events/days.js";
import { dayOfMonth, dayTitle, monthShort, startParts, weekday, venueName } from "../events/format.js";
import Page from "../ui/Page.jsx";
import Picture from "../ui/Picture.jsx";
import PullRefresh from "../ui/PullRefresh.jsx";
import Skeleton from "../ui/Skeleton.jsx";

// Kept while the app is open, so coming back shows the same day.
let picked = null;

function DayStrip({ days, chosen, onChoose }) {
  return (
    <div className="days" role="group" aria-label={tx("Day")}>
      {days.map(({ day, hasEvents }) => (
        <button key={day} type="button" aria-pressed={day === chosen} disabled={!hasEvents} onClick={() => onChoose(day)}>
          {weekday(dayMs(day))}
          <b>{dayOfMonth(dayMs(day))}</b>
          {hasEvents && <i />}
        </button>
      ))}
    </div>
  );
}

function PosterCard({ event, onOpen }) {
  const [broken, setBroken] = useState(false);
  const { ms } = startParts(event);
  const pictured = Boolean(event.pictures?.[0]) && !broken;
  return (
    <button type="button" className="poster-card" onClick={() => onOpen(event)}>
      <span className="art" onErrorCapture={() => setBroken(true)}>
        <Picture event={event} width={IMAGE_WIDTH.card} />
        {!pictured && ms !== null && (
          <span className="art-day">
            <b>{dayOfMonth(ms)}</b>
            {monthShort(ms)}
          </span>
        )}
      </span>
      <strong>{event.name}</strong>
      <small>
        {venueName(event)}
        {isEventSoldOut(event) && <em> {tx("Sold out")}</em>}
      </small>
    </button>
  );
}

function Week({ events }) {
  const { nav } = useApp();
  const [wanted, setWanted] = useState(picked);
  const dated = datedEvents(events);
  const strip = weekStrip(dated);
  const chosen = chosenDay(strip, wanted);
  const { on, later } = splitByDay(dated, chosen);
  const open = (event) => nav.go({ name: "event", eventId: event._id });
  if (!dated.length) return <Empty title={tx("No events yet")} text={tx("New events will show up here.")} />;
  return (
    <>
      <DayStrip days={strip.days} chosen={chosen} onChoose={(day) => setWanted((picked = day))} />
      {chosen !== null && (
        <>
          <h1 className="title">{dayTitle(chosen)}</h1>
          <div className="rail">
            {on.map((event) => (
              <PosterCard key={event._id} event={event} onOpen={open} />
            ))}
          </div>
        </>
      )}
      {later.length > 0 && (
        <section className="listing">
          <h2>{tx("Coming up")}</h2>
          {later.map((event) => (
            <EventLine key={event._id} event={event} onOpen={open} />
          ))}
        </section>
      )}
    </>
  );
}

export default function Events() {
  const { nav } = useApp();
  const { data, error, loading, reload } = useLoad(() => api("/api/events"), "events", { remember: true });
  return (
    <Page memory="events" className="edge">
      <PullRefresh onRefresh={reload} />
      <div className="masthead">
        <img src={logo} alt="Paysso" />
        <button type="button" className="icon" aria-label={tx("Search")} onClick={() => nav.go({ name: "search" })}>
          <Search size={25} aria-hidden="true" />
        </button>
      </div>
      {!data && loading && <Skeleton blocks={[[62], [32, "45%"], [328, 262], [20, "60%"]]} />}
      {!data && !loading && <Failed error={error} onRetry={reload} />}
      {data && <Week events={data.events} />}
    </Page>
  );
}
