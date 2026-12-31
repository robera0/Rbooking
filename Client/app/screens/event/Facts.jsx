// Date and place side by side; the place opens the map.
import { tx } from "../../../src/i18n/index.js";
import { eventMap } from "../../../src/lib/eventMap.js";
import { useLoad } from "../../../telegram/useLoad.js";
import { api } from "../../api.js";
import { startParts, venueName } from "../../events/format.js";
import { openLink } from "../../platform.js";

function Place({ event }) {
  // Where a pasted map link leads, when there is one.
  const { data } = useLoad(() => api(`/api/events/${event._id}/map`).catch(() => null), `map:${event._id}`, { remember: true });
  const map = eventMap(event, data?.place);
  const place = venueName(event);
  if (!map) return <div>{place && <b>{place}</b>}</div>;
  return (
    <button type="button" data-step="map_open" data-track="venue-map" onClick={() => openLink(map.openUrl)}>
      <b>{place}</b>
      {tx("Open map")}
    </button>
  );
}

export default function Facts({ event }) {
  const { date, time } = startParts(event);
  return (
    <div className="facts-two">
      <div>
        <b>{date}</b>
        {time}
      </div>
      <Place event={event} />
    </div>
  );
}
