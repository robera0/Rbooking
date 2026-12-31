// When and where, on every page about one event.
import { CalendarDays, MapPin } from "lucide-react";
import { placeLabel, whenLabel } from "../lib/events.js";

export default function Facts({ event }) {
  const place = placeLabel(event);
  return (
    <ul className="facts">
      <li>
        <CalendarDays size={20} aria-hidden="true" />
        {whenLabel(event, { named: true })}
      </li>
      {place && (
        <li>
          <MapPin size={20} aria-hidden="true" />
          {place}
        </li>
      )}
    </ul>
  );
}
