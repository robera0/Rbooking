// An event as a line of a listing: the day on the left, the poster on the right.
import { tx } from "../../src/i18n/index.js";
import { IMAGE_WIDTH } from "../../src/lib/imageUrl.js";
import { isEventSoldOut } from "../../src/lib/soldOut.js";
import Picture from "../ui/Picture.jsx";
import { dayOfMonth, monthShort, startParts, venueName } from "./format.js";

/** `selling`: false where the event is not being offered, as in past tickets. */
export default function EventLine({ event, onOpen, selling = true }) {
  const { ms } = startParts(event);
  return (
    <button type="button" className="listed" onClick={() => onOpen(event)}>
      <span className="date">
        {ms === null ? <b>–</b> : <b>{dayOfMonth(ms)}</b>}
        {ms === null ? tx("TBA") : monthShort(ms)}
      </span>
      <span className="about-line">
        <strong>{event.name}</strong>
        <small>{venueName(event)}</small>
        {selling && isEventSoldOut(event) && <small className="sold">{tx("Sold out")}</small>}
      </span>
      <Picture event={event} width={IMAGE_WIDTH.thumb} className="mini" />
    </button>
  );
}
