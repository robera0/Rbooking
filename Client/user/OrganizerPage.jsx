// One organizer's public page: who they are, what is coming and what has been.
// Backed by GET /api/organizers/:id. Search engines are pointed here too.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarX } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import api from "@/Context/api/api.config";
import { useService } from "@/Context/ServiceContext";
import { tx } from "@/i18n";
import { eventIdFromParam, eventPath } from "@/lib/eventLink";
import { IMAGE_WIDTH, sizedImage } from "@/lib/imageUrl";
import { isEventSoldOut } from "@/lib/soldOut";
import { useTimeFormat } from "@/lib/useTimeFormat";
import { useOrganizerHead } from "@/lib/useSeo";
import EventTile from "./components/EventTile";

const GRID_CLASS = "grid grid-cols-1 gap-x-4 gap-y-9 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-6";

const initialsOf = (name) =>
  name.split(" ").filter(Boolean).map((word) => [...word][0]).join("").slice(0, 2).toUpperCase();

function Header({ organizer }) {
  const { organizationName: name, avatarUrl, upcoming, past } = organizer;
  const count = upcoming.length + past.length;
  return (
    <header className="flex items-center gap-4 pt-6 sm:gap-6 sm:pt-10">
      {avatarUrl ? (
        <img src={sizedImage(avatarUrl, IMAGE_WIDTH.thumb)} alt="" className="h-20 w-20 shrink-0 rounded-full object-cover sm:h-24 sm:w-24" />
      ) : (
        <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#1C1F22] text-2xl font-bold text-[#FF9D3D] sm:h-24 sm:w-24">
          {initialsOf(name)}
        </span>
      )}
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-bold leading-tight sm:text-4xl">{name}</h1>
        <p className="mt-1 text-sm text-gray-400">
          {tx(count === 1 ? "{count} event hosted" : "{count} events hosted", { count })}
        </p>
      </div>
    </header>
  );
}

function Section({ title, events, apiUrl, organizerName, name }) {
  if (events.length === 0) return null;
  return (
    <section data-section={name} className="pt-10">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      <div className={GRID_CLASS}>
        {events.map((event) => (
          <EventTile
            key={event._id}
            event={event}
            apiUrl={apiUrl}
            href={eventPath(event, organizerName)}
            soldOut={isEventSoldOut(event)}
            showWishlist={false}
          />
        ))}
      </div>
    </section>
  );
}

const Loading = () => (
  <div className="animate-pulse pt-6 sm:pt-10" aria-busy="true">
    <div className="flex items-center gap-4">
      <div className="h-20 w-20 rounded-full bg-white/[0.05]" />
      <div className="h-7 w-48 rounded bg-white/[0.05]" />
    </div>
    <div className={`${GRID_CLASS} pt-10`}>
      <div className="aspect-[4/5] rounded-2xl bg-white/[0.04]" />
      <div className="aspect-[4/5] rounded-2xl bg-white/[0.04]" />
    </div>
  </div>
);

function NotShown({ missing, onRetry }) {
  return (
    <div className="flex flex-col items-center px-6 py-24 text-center">
      <CalendarX size={28} className="text-gray-500" />
      <h1 className="mt-4 text-xl font-bold">
        {missing ? tx("This organizer has no public events") : tx("We could not load this page")}
      </h1>
      {missing ? (
        <Link to="/" className="mt-6 flex h-12 items-center rounded-full bg-[#FF7A00] px-7 text-sm font-bold text-black">{tx("Browse more events")}</Link>
      ) : (
        <button type="button" onClick={onRetry} className="mt-6 h-12 rounded-full bg-[#FF7A00] px-7 text-sm font-bold text-black">{tx("Try again")}</button>
      )}
    </div>
  );
}

export default function OrganizerPage() {
  useTimeFormat();
  const id = eventIdFromParam(useParams().organizerId);
  const { API_URL } = useService();
  const { data: organizer, error, refetch } = useQuery({
    queryKey: ["organizer", id],
    queryFn: async () => (await api.get(`/api/organizers/${id}`)).data.organizer,
    retry: (tries, failure) => failure?.response?.status !== 404 && tries < 2,
  });
  useOrganizerHead(organizer);
  // Opened from the bottom of an event, it still starts at the top.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [id]);

  const shared = { apiUrl: API_URL, organizerName: organizer?.organizationName };
  return (
    <div className="min-h-screen bg-[#121417] pb-28 text-white">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-12">
        {!organizer && !error && <Loading />}
        {!organizer && error && <NotShown missing={error.response?.status === 404} onRetry={refetch} />}
        {organizer && (
          <>
            <Header organizer={organizer} />
            <Section name="organizer-upcoming" title={tx("Upcoming events")} events={organizer.upcoming} {...shared} />
            <Section name="organizer-past" title={tx("Past events")} events={organizer.past} {...shared} />
          </>
        )}
      </div>
    </div>
  );
}
