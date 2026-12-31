import { useState } from "react";
import { Ticket } from "lucide-react";
import { IMAGE_WIDTH, sizedImage } from "../../src/lib/imageUrl.js";
import { imageUrl } from "../api.js";
import { dayParts } from "../lib/events.js";

export const hasPicture = (event) => Boolean(event?.pictures?.[0]);

/** The event's picture, or its day when there is none. */
export default function Poster({ event, width = IMAGE_WIDTH.thumb, className = "thumb" }) {
  const [broken, setBroken] = useState(false);
  if (hasPicture(event) && !broken) {
    const src = sizedImage(imageUrl(event.pictures[0]), width);
    return <img className={className} src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
  }
  const day = dayParts(event);
  return (
    <span className={`${className} day`} aria-hidden="true">
      {day ? (
        <>
          {day.month}
          <b>{day.day}</b>
        </>
      ) : (
        <Ticket size={28} />
      )}
    </span>
  );
}
