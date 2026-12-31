import { Link } from "react-router-dom";
import { ArrowRight, MapPin, Ticket } from "lucide-react";
import { useClubs } from "@/lib/clubApi";
import { formatBirr } from "@/lib/checkout";
import { IMAGE_WIDTH, sizedImage } from "@/lib/imageUrl";
import { tx } from "@/i18n";

function ClubCard({ club }) {
  return (
    <Link
      to={`/club/rsvp/${club._id}`}
      className="group block overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0e0f11] transition hover:border-white/20 focus-visible:outline-2 focus-visible:outline-[#FF7A00]"
    >
      <div className="aspect-[16/10] overflow-hidden bg-white/[0.04]">
        {club.coverPage && (
          <img
            src={sizedImage(club.coverPage, IMAGE_WIDTH.card)}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        )}
      </div>
      <div className="space-y-2 p-5">
        <h2 className="text-lg font-bold text-white">{club.name}</h2>
        <p className="flex items-center gap-1.5 text-[13px] text-gray-400">
          <MapPin size={14} aria-hidden="true" />
          {[club.address?.city, club.vibe].filter(Boolean).join(" · ")}
        </p>
        <div className="flex items-end justify-between gap-3 pt-2">
          {club.fromPrice > 0 ? (
            <p className="text-[13px] text-gray-400">
              {tx("Tables from")}
              <span className="block text-base font-black text-white">{formatBirr(club.fromPrice)}</span>
            </p>
          ) : (
            <p className="text-sm font-bold text-white">{tx("Free tables available")}</p>
          )}
          <span className="flex h-11 items-center gap-2 text-sm font-bold text-[#FF9D3D]">
            {tx("See tables")} <ArrowRight size={16} aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function ClubsPage() {
  const clubs = useClubs();
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-32 pt-10 text-white sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{tx("Clubs")}</h1>
          <p className="mt-2 text-sm text-gray-400">{tx("Reserve a table and skip the wait at the door.")}</p>
        </div>
        <Link to="/club/rsvp/ticket" className="flex h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold hover:bg-white/10">
          <Ticket size={16} aria-hidden="true" /> {tx("My reservations")}
        </Link>
      </header>

      {clubs.isLoading ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-3xl bg-white/[0.04]" />)}
        </div>
      ) : clubs.isError ? (
        <button type="button" onClick={() => clubs.refetch()} className="mt-10 min-h-11 text-sm font-semibold text-[#FF9D3D]">
          {tx("Couldn’t load the clubs. Try again")}
        </button>
      ) : clubs.data.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-white/15 px-6 py-16 text-center">
          <h2 className="text-lg font-bold">{tx("No clubs are taking reservations yet")}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-400">{tx("Check back soon. In the meantime, see what events are on.")}</p>
          <Link to="/" className="mt-6 inline-flex h-12 items-center rounded-2xl bg-[#FF7A00] px-6 text-sm font-black text-black">
            {tx("Browse events")}
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {clubs.data.map((club) => <ClubCard key={club._id} club={club} />)}
        </div>
      )}
    </div>
  );
}
