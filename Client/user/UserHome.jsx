// src/user/UserHome.jsx
// Discover page: search and quick filters, featured events, then every event
// grouped by when it happens. Backed by GET /api/events and /api/featuredEvents.

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Ticket } from "lucide-react";
import toast from "react-hot-toast";
import { eventService } from "@/Context/ApiEvent";
import { useEventList, useFeaturedEvents } from "@/lib/useEventLists";
import { useService } from "@/Context/ServiceContext";
import { useWishlistMutation } from "./api/addwishlist.api.jsx";
import { sortFeaturedEvents } from "@/lib/featuredEventsSort";
import { isEventSoldOut } from "@/lib/soldOut";
import { addisToday, groupEvents, matchesFilter } from "@/lib/discover";
import Lights from "@/components/festive/Lights";
import Snow from "@/components/festive/Snow";
import EventTile from "./components/EventTile";
import FeaturedHero from "./discover/FeaturedHero";
import DiscoverToolbar from "./discover/DiscoverToolbar";
import { tx } from "@/i18n";
import { useSearchStep } from "@/insights/useSearchStep";

const GRID_CLASS =
  "grid grid-cols-1 gap-x-4 gap-y-9 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-6 2xl:grid-cols-5";
const HERO_MAX_SLIDES = 5;

const TileSkeleton = () => (
  <div className="animate-pulse">
    <div className="aspect-[4/5] rounded-2xl bg-white/[0.04]" />
    <div className="mt-3 space-y-2">
      <div className="h-3.5 w-4/5 rounded bg-white/[0.05]" />
      <div className="h-2.5 w-1/2 rounded bg-white/[0.03]" />
    </div>
  </div>
);

const NoEvents = ({ onClear }) => (
  <div className="mt-10 flex flex-col items-center rounded-3xl border border-dashed border-white/10 px-6 py-20 text-center">
    <Ticket size={28} className="text-gray-600" />
    <h2 className="mt-4 text-xl font-bold">{tx("No events match")}</h2>
    <p className="mt-1 text-sm text-gray-400">{tx("Try another search or date.")}</p>
    <button
      type="button"
      onClick={onClear}
      className="mt-6 h-12 rounded-full bg-[#FF7A00] px-7 text-sm font-bold text-black transition hover:bg-white"
    >
      {tx("Show all events")}
    </button>
  </div>
);

const UserHome = () => {
  const { user, wishlist } = eventService();
  const { events, eventLoading } = useEventList();
  const featuredEvents = useFeaturedEvents();
  const {
    type, setType, date, setDate, artist, setArtist, venues, setVenues,
    search, setSearch, setCommentId, API_URL,
  } = useService();
  const { mutation: wishlistMutation } = useWishlistMutation();
  const navigate = useNavigate();
  const location = useLocation();
  const [filter, setFilter] = useState("all");
  const today = addisToday();

  // Category, artist and venue are chosen on other pages and have no control
  // here, so they must not carry over and quietly hide events.
  useEffect(() => {
    setType("");
    setArtist("");
    setVenues("");
  }, [setType, setArtist, setVenues]);

  const all = useMemo(() => events?.events ?? [], [events]);
  const sections = useMemo(
    () =>
      groupEvents(
        all.filter((event) => matchesFilter(filter, event, today)),
        today,
        isEventSoldOut,
      ),
    [all, filter, today],
  );

  // The banner only shows events that can still be booked.
  const heroSlides = useMemo(() => {
    const featured = sortFeaturedEvents(featuredEvents?.events ?? []);
    const seen = new Set();
    return [...featured, ...all]
      .filter((event) => {
        if (!event?._id || seen.has(event._id)) return false;
        seen.add(event._id);
        return !isEventSoldOut(event);
      })
      .slice(0, HERO_MAX_SLIDES);
  }, [featuredEvents, all]);

  useSearchStep(search, sections.reduce((sum, section) => sum + section.events.length, 0), !eventLoading);

  const browsing = filter === "all" && !(type || date || artist || venues || search);

  const checkWishlist = (eventId) =>
    Boolean(wishlist?.wishlist?.items?.some((item) => item?.eventId?._id === eventId));

  const handleWishlistToggle = (event, clickEvent) => {
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    if (!user) {
      toast.error(tx("Please sign in to save events"), { id: "signin-required" });
      navigate("/login", { state: { from: location } });
      return;
    }
    wishlistMutation.mutate({
      eventId: event._id,
      ticketId: event.tickets?.[0]?._id,
      isAdding: !checkWishlist(event._id),
    });
  };

  const clearFilters = () => {
    setFilter("all");
    setType("");
    setDate("");
    setArtist("");
    setVenues("");
    setSearch("");
  };

  const openEvent = (event) => setCommentId(event._id);
  // Where the Christmas snow settles.
  const heroRef = useRef(null);

  return (
    <div className="min-h-screen bg-[#121417] pb-28 text-white">
      <h1 className="sr-only">{tx("Events in Ethiopia")}</h1>
      <div className="mx-auto w-full max-w-[1536px] px-4 sm:px-6 lg:px-12">
        <DiscoverToolbar
          search={search}
          onSearch={setSearch}
          filter={filter}
          onFilter={setFilter}
          date={date}
          onDate={setDate}
        />

        <Lights className="-mx-4 sm:-mx-6 lg:-mx-12" />
        <Snow cardRef={heroRef} />

        {browsing && (
          <div data-section="featured">
          <FeaturedHero
            cardRef={heroRef}
            slides={heroSlides}
            apiUrl={API_URL}
            isSaved={checkWishlist}
            saving={wishlistMutation.isPending}
            onSave={handleWishlistToggle}
            onOpen={openEvent}
          />
          </div>
        )}

        {eventLoading ? (
          <div className={`${GRID_CLASS} pt-8`}>
            {Array.from({ length: 4 }).map((_, index) => (
              <TileSkeleton key={index} />
            ))}
          </div>
        ) : sections.length === 0 ? (
          <NoEvents onClear={clearFilters} />
        ) : (
          sections.map((section) => (
            <section key={section.key} data-section={`events-${section.key}`} className="pt-9">
              <h2 className="mb-4 flex items-baseline gap-3 text-xl font-bold max-[389px]:mb-3 max-[389px]:text-[17px]">
                {section.title}
                {section.range && (
                  <span className="text-sm font-medium text-gray-500 max-[389px]:text-xs">{section.range}</span>
                )}
              </h2>
              <div className={GRID_CLASS}>
                {section.events.map((event) => (
                  <EventTile
                    key={event._id}
                    event={event}
                    apiUrl={API_URL}
                    soldOut={isEventSoldOut(event)}
                    isWishlisted={checkWishlist(event._id)}
                    onWishlist={handleWishlistToggle}
                    onOpen={openEvent}
                  />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
};

export default UserHome;
