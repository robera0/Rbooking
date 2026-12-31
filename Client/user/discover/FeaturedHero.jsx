import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, Heart, MapPin, Ticket } from "lucide-react";
import {
  eventDateLabel,
  eventHref,
  eventImageUrl,
  eventPriceLabel,
  eventVenueLabel,
} from "../components/EventTile";
import { useCarousel } from "./useCarousel";
import { tx } from "@/i18n";
import { IMAGE_WIDTH } from "@/lib/imageUrl";

const FALLBACK = "/datebackground.jpg";
const showFallback = (e) => {
  e.currentTarget.onerror = null;
  e.currentTarget.src = FALLBACK;
};

function Actions({ event, saved, saving, onSave, onOpen }) {
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-3">
      <Link
        to={eventHref(event, false)}
        onClick={() => onOpen(event)}
        className="inline-flex h-12 items-center gap-2 rounded-full bg-[#FF7A00] px-6 text-[13px] max-[389px]:h-10 max-[389px]:px-4 max-[389px]:text-[12px] font-bold text-black transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white lg:px-8 lg:text-sm"
      >
        <Ticket size={17} />
        {tx("Get tickets")}
      </Link>
      <button
        type="button"
        onClick={(e) => onSave(event, e)}
        disabled={saving}
        aria-pressed={saved}
        aria-label={saved ? tx("Remove from wishlist") : tx("Save to wishlist")}
        className={`inline-flex h-12 items-center gap-2 rounded-full border px-6 text-[13px] max-[389px]:h-10 max-[389px]:px-4 max-[389px]:text-[12px] font-bold backdrop-blur transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] lg:text-sm ${
          saved
            ? "border-[#FF7A00] bg-[#FF7A00]/15 text-[#FF7A00]"
            : "border-white/20 bg-black/40 text-white hover:bg-black/60"
        }`}
      >
        <Heart size={17} fill={saved ? "currentColor" : "none"} />
        {saved ? tx("Saved") : tx("Save")}
      </button>
    </div>
  );
}

function Badge() {
  return (
    <span className="inline-flex rounded-full bg-[#FF7A00] px-3 py-1 text-[11px] max-[389px]:px-2.5 max-[389px]:py-0.5 max-[389px]:text-[10px] font-bold text-black">
      {tx("Featured")}
    </span>
  );
}

// Phones: the poster fills the whole card, trimmed at the edges if its shape
// differs, with the details and the dots laid over its lower part. Tablets have
// a wide card, so there the whole poster is shown over a blurred copy.
function PhoneSlide({ event, src, onOpen, ...actions }) {
  return (
    <div className="relative aspect-[4/5] sm:aspect-[4/3] lg:hidden">
      <img src={src} alt="" aria-hidden="true" className="absolute inset-0 hidden h-full w-full scale-110 object-cover opacity-60 blur-2xl sm:block" />
      <img src={src} alt={event.name} onError={showFallback} className="absolute inset-0 h-full w-full object-cover sm:object-contain" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/80 via-40% to-transparent to-80%" />
      <Link to={eventHref(event, false)} onClick={() => onOpen(event)} aria-label={event.name} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 pb-10 max-[389px]:p-4 max-[389px]:pb-9">
        <Badge />
        <h2 className="mt-3 text-xl font-bold leading-tight max-[389px]:mt-2 max-[389px]:text-[16px]">{event.name}</h2>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] max-[389px]:mt-1.5 max-[389px]:gap-x-3 max-[389px]:text-[11px] text-white/80">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays size={14} className="text-[#FF7A00]" />
            {eventDateLabel(event)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={14} className="text-[#FF7A00]" />
            {eventVenueLabel(event)}
          </span>
          <span className="font-bold text-[#FF7A00]">{eventPriceLabel(event)}</span>
        </p>
        <div className="mt-4">
          <Actions event={event} onOpen={onOpen} {...actions} />
        </div>
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10">
        <Icon size={19} className="text-[#FF9D3D]" />
      </span>
      <div className="min-w-0">
        <dt className="text-[12px] text-white/55">{label}</dt>
        <dd className="truncate text-[15px] font-semibold">{value}</dd>
      </div>
    </div>
  );
}

// Desktop: the whole poster on one side, the details beside it, and a blurred
// copy of the poster filling the rest.
function DesktopSlide({ event, src, onOpen, ...actions }) {
  return (
    <div className="relative hidden h-[470px] lg:block">
      <img src={src} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover blur-3xl saturate-150" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/45 via-black/65 to-black/80" />
      <div className="relative flex h-full items-center gap-12 px-20 xl:gap-16">
        <Link
          to={eventHref(event, false)}
          onClick={() => onOpen(event)}
          className="flex h-[418px] w-[340px] shrink-0 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00]"
        >
          <img src={src} alt={event.name} onError={showFallback} className="max-h-full max-w-full rounded-2xl object-contain shadow-[0_24px_60px_rgba(0,0,0,0.6)]" />
        </Link>
        <div className="min-w-0 flex-1">
          <Badge />
          <h2 className="mt-4 line-clamp-2 text-4xl font-bold leading-[1.1] tracking-tight xl:text-5xl">
            {event.name}
          </h2>
          <dl className="mt-7 grid max-w-xl grid-cols-2 gap-x-6 gap-y-4">
            <Fact icon={CalendarDays} label={tx("Date")} value={eventDateLabel(event)} />
            <Fact icon={MapPin} label={tx("Venue")} value={eventVenueLabel(event)} />
            <Fact icon={Ticket} label={tx("Tickets from")} value={eventPriceLabel(event)} />
          </dl>
          <div className="mt-8">
            <Actions event={event} onOpen={onOpen} {...actions} />
          </div>
        </div>
      </div>
    </div>
  );
}

const arrow =
  "absolute top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/45 backdrop-blur transition hover:bg-black/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] lg:flex";

export default function FeaturedHero({ cardRef, slides, apiUrl, isSaved, saving, onSave, onOpen }) {
  const { index, go, handlers } = useCarousel(
    slides.length,
    slides.map((s) => s._id).join(","),
  );
  const event = slides[index];
  if (!event) return null;
  const shared = {
    event,
    src: eventImageUrl(event, apiUrl, IMAGE_WIDTH.banner),
    saved: isSaved(event._id),
    saving,
    onSave,
    onOpen,
  };

  return (
    <section
      ref={cardRef}
      aria-roledescription="carousel"
      aria-label={tx("Featured events")}
      className="relative mt-4 overflow-hidden rounded-3xl border border-white/[0.08] bg-[#1C1F22] lg:mt-6"
      {...handlers}
    >
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={event._id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <PhoneSlide {...shared} />
          <DesktopSlide {...shared} />
        </motion.div>
      </AnimatePresence>

      {slides.length > 1 && (
        <>
          <button type="button" aria-label={tx("Previous featured event")} onClick={() => go(index - 1)} className={`${arrow} left-4`}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" aria-label={tx("Next featured event")} onClick={() => go(index + 1)} className={`${arrow} right-4`}>
            <ChevronRight size={20} />
          </button>
          <div className="absolute inset-x-0 bottom-4 z-10 flex items-center justify-center gap-2 lg:inset-x-auto lg:right-6 lg:rounded-full lg:bg-black/45 lg:px-2.5 lg:py-2 lg:backdrop-blur">
            {slides.map((slide, i) => (
              <button
                key={slide._id}
                type="button"
                aria-label={tx("Show {name}", { name: slide.name })}
                aria-current={i === index ? "true" : undefined}
                onClick={() => go(i)}
                className={`relative h-1.5 rounded-full transition-all before:absolute before:-inset-x-1 before:-inset-y-3 before:content-[''] ${
                  i === index ? "w-7 bg-[#FF7A00]" : "w-1.5 bg-white/40 hover:bg-white/70"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
