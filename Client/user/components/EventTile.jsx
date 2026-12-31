// src/user/components/EventTile.jsx
// Posh-style event poster card shared by the Discover and Explore pages.
// Maps to GET /api/events (the parent passes one event from that payload).

import { Link } from "react-router-dom";
import { Heart, Share2 } from "lucide-react";
import { isDateTbd, isPostponed } from "@/lib/postponed";
import { dateLocale, tx } from "@/i18n";
import { IMAGE_WIDTH, sizedImage } from "@/lib/imageUrl";
import { eventPath } from "@/lib/eventLink";
import { lowestOpenPrice, venueNameOf } from "@/lib/eventLabels";
import { isEventPassed8Hours } from "@/lib/eventEnded";

const FALLBACK_IMAGE = "/datebackground.jpg";
const FALLBACK_TZ = "Africa/Addis_Ababa";

export const eventTimeZone = (event) => event?.dates?.timezone || FALLBACK_TZ;

export const eventImageUrl = (event, apiUrl, width = IMAGE_WIDTH.card) => {
  const first = event?.pictures?.[0];
  if (!first) return FALLBACK_IMAGE;
  if (first.startsWith("http")) return sizedImage(first, width);
  return apiUrl ? `${apiUrl}/${first}` : `/${first}`;
};

export const eventDateLabel = (event) => {
  // Postponed events say so on every card; an undecided date shows no stale date.
  if (isDateTbd(event)) return tx("Postponed · date TBA");
  const label = plainDateLabel(event);
  return isPostponed(event) ? tx("Postponed · {date}", { date: label }) : label;
};

const plainDateLabel = (event) => {
  const raw = event?.dates?.start?.dateTime;
  if (!raw) return event?.dates?.start?.localDate || tx("Date TBA");
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return event?.dates?.start?.localDate || tx("Date TBA");
  }
  return parsed.toLocaleDateString(dateLocale(), {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: eventTimeZone(event),
  });
};

export const eventVenueLabel = (event) =>
  venueNameOf(event) || tx("Venue TBA");

export const eventPriceLabel = (event) => {
  const min = lowestOpenPrice(event);
  if (min === 0) return tx("Free");
  if (min === null) return tx("Tickets");
  return tx("{price} Birr", { price: min });
};

export const eventHref = (event, soldOut) =>
  !soldOut && event?.tickets?.length > 0
    ? `${eventPath(event)}/tickets/${event.tickets[0]?._id}`
    : eventPath(event);

const EventTile = ({
  event,
  apiUrl,
  soldOut = false,
  isWishlisted = false,
  onWishlist,
  onOpen,
  onShare,
  href,
  showWishlist = true,
}) => {
  if (!event) return null;
  const goneLabel = isEventPassed8Hours(event) ? tx("Ended") : tx("Sold out");

  return (
    <article className="group relative">
      <Link
        to={href || eventHref(event, soldOut)}
        onClick={() => onOpen?.(event)}
        aria-label={`${event.name} — ${eventDateLabel(event)}`}
        className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] focus-visible:ring-offset-4 focus-visible:ring-offset-[#121417]"
      >
        <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-[#1C1F22]">
          <img
            src={eventImageUrl(event, apiUrl)}
            alt={event.name}
            loading="lazy"
            decoding="async"
            onError={(imageEvent) => {
              imageEvent.currentTarget.onerror = null;
              imageEvent.currentTarget.src = FALLBACK_IMAGE;
            }}
            className={`h-full w-full object-cover text-transparent transition duration-700 group-hover:scale-[1.04] ${
              soldOut ? "grayscale-[.6] brightness-50" : ""
            }`}
          />

          {soldOut && (
            <>
              <div className="pointer-events-none absolute inset-0 bg-black/35" />
              {/* Red corner ribbon across the top-left of the poster */}
              <div className="pointer-events-none absolute -left-12 top-7 z-[5] w-48 -rotate-[38deg] bg-red-600 py-1.5 text-center text-[10px] font-black uppercase tracking-[0.24em] text-white shadow-lg shadow-black/50">
                {goneLabel}
              </div>
            </>
          )}

        </div>

        <div className={`mt-3 space-y-0.5 ${soldOut ? "opacity-55" : ""}`}>
          <p className="text-[13px] font-bold text-[#FF9D3D] max-[389px]:text-[11px]">
            {eventDateLabel(event)}
          </p>
          <h3 className="line-clamp-2 text-[18px] font-bold leading-snug text-white transition-colors group-hover:text-[#FF7A00] lg:text-[16px] max-[389px]:text-[15px]">
            {event.name}
          </h3>
          <p className="line-clamp-1 text-[13px] text-gray-400 max-[389px]:text-[12px]">
            {eventVenueLabel(event)}
          </p>
          <p className={`pt-0.5 text-[14px] font-bold max-[389px]:text-[12px] ${soldOut ? "text-red-400" : "text-white"}`}>
            {soldOut ? goneLabel : eventPriceLabel(event)}
          </p>
        </div>
      </Link>

      {showWishlist && (
        <button
          type="button"
          onClick={(clickEvent) => onWishlist?.(event, clickEvent)}
          aria-label={
            isWishlisted
              ? tx("Remove {name} from wishlist", { name: event.name })
              : tx("Save {name} to wishlist", { name: event.name })
          }
          aria-pressed={isWishlisted}
          className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121417] active:scale-90 ${
            isWishlisted
              ? "border-[#FF7A00]/60 bg-[#FF7A00]/10 text-[#FF7A00] shadow-lg shadow-[#FF7A00]/15"
              : "border-white/10 bg-black/30 text-white hover:bg-black/60"
          }`}
        >
          <Heart
            size={15}
            fill={isWishlisted ? "currentColor" : "none"}
            strokeWidth={2.5}
          />
        </button>
      )}

      {showWishlist && onShare && (
        <button
          type="button"
          onClick={(clickEvent) => onShare(event, clickEvent)}
          aria-label={tx("Share {name}", { name: event.name })}
          className="absolute right-3 top-14 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/30 text-white backdrop-blur-md transition hover:bg-black/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#121417] active:scale-90"
        >
          <Share2 size={14} />
        </button>
      )}
    </article>
  );
};

export default EventTile;
