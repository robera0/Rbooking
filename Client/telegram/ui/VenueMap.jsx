// The place on a map. Tapping it opens Google Maps, for directions.
import { MapPin } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { eventMap, mapLinkOf } from "../../src/lib/eventMap.js";
import { api } from "../api.js";
import { openLink } from "../tg.js";
import { useLoad } from "../useLoad.js";

const findPlace = (event) => (mapLinkOf(event) ? api(`/api/events/${event._id}/map`) : Promise.resolve(null));

export default function VenueMap({ event }) {
  const { data, loading } = useLoad(() => findPlace(event), `map:${event._id}`, { remember: true });
  // When the lookup fails the map still shows the written address.
  const map = eventMap(event, data?.place);
  if (!map) return null;
  return (
    <button type="button" className="map" data-step="map_open" data-track="venue-map" onClick={() => openLink(map.openUrl)}>
      {map.embedUrl && (data || !loading) && (
        <iframe title={tx("Venue map")} src={map.embedUrl} loading="lazy" tabIndex={-1} />
      )}
      <span className="map-open">
        <MapPin size={16} aria-hidden="true" />
        {tx("Open map")}
      </span>
    </button>
  );
}
