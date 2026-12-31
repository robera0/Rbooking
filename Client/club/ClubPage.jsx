import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock3, MapPin, Shirt } from "lucide-react";
import { useClub } from "@/lib/clubApi";
import { hoursOn, openNights, tonight } from "@/lib/clubFormat";
import { useTimeFormat } from "@/lib/useTimeFormat";
import { IMAGE_WIDTH, sizedImage } from "@/lib/imageUrl";
import { tx } from "@/i18n";
import NightPicker from "./parts/NightPicker";
import TablePicker from "./parts/TablePicker";
import BookingForm from "./parts/BookingForm";

export default function ClubPage() {
  useTimeFormat();
  const { clubId } = useParams();
  const [chosenNight, setNight] = useState("");
  const [tableId, setTableId] = useState("");
  const query = useClub(clubId, chosenNight || tonight());
  // Availability must be for the night shown, which is not tonight when the
  // club is closed tonight.
  const firstNight = openNights(query.data?.club.openingHours)[0];
  useEffect(() => {
    if (!chosenNight && firstNight) setNight(firstNight);
  }, [chosenNight, firstNight]);
  const back = (
    <Link to="/club/rsvp" className="inline-flex h-11 items-center gap-2 text-sm font-semibold text-gray-400 hover:text-white">
      <ArrowLeft size={16} aria-hidden="true" /> {tx("All clubs")}
    </Link>
  );

  if (query.isLoading) return <div className="mx-auto mt-10 h-96 max-w-5xl animate-pulse rounded-3xl bg-white/[0.04]" />;
  if (query.isError) {
    return (
      <div className="mx-auto max-w-5xl px-5 pt-10 text-white">
        {back}
        <p className="mt-6 text-sm text-gray-400">{tx("This club is not taking reservations right now.")}</p>
      </div>
    );
  }

  const { club, tables, night } = query.data;
  const nights = openNights(club.openingHours);
  const shown = chosenNight || nights[0] || night;
  const table = tables.find((t) => t._id === tableId && !t.taken);
  const hours = hoursOn(club.openingHours, shown);
  const facts = [
    [MapPin, [club.address?.streetAddress, club.address?.city].filter(Boolean).join(", ")],
    [Clock3, hours],
    [Shirt, club.dressCode],
  ].filter(([, text]) => text);

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-32 pt-6 text-white sm:px-8">
      {back}
      {club.coverPage && (
        <img src={sizedImage(club.coverPage, IMAGE_WIDTH.banner)} alt="" className="mt-2 h-40 w-full rounded-3xl object-cover sm:h-52" />
      )}
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">{club.name}</h1>
      {club.vibe && <p className="mt-1 text-sm text-[#FF9D3D]">{club.vibe}</p>}
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
        {facts.map(([Icon, text]) => (
          <li key={text} className="flex items-center gap-2 text-[13px] text-gray-300">
            <Icon size={15} className="text-gray-500" aria-hidden="true" /> {text}
          </li>
        ))}
      </ul>
      {club.description && <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400">{club.description}</p>}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <NightPicker nights={nights} value={shown} onChange={(next) => { setNight(next); setTableId(""); }} />
          <TablePicker tables={tables} selectedId={table?._id} onSelect={setTableId} />
        </div>
        <div className="lg:sticky lg:top-24 lg:self-start">
          <BookingForm clubId={clubId} night={shown} table={table} holdMinutes={club.holdMinutes} />
        </div>
      </div>
    </div>
  );
}
