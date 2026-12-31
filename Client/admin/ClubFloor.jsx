import { errorText, useOwnClub } from "../src/lib/clubApi";
import TableEditor from "./club/TableEditor";
import ClubSettings from "./club/ClubSettings";

export default function ClubFloor() {
  const club = useOwnClub();
  if (club.isLoading) return <p className="text-sm text-gray-400">Loading</p>;
  if (club.isError) return <p className="text-sm text-gray-400">{errorText(club.error, "Could not load your club.")}</p>;
  return (
    <div className="w-full max-w-4xl space-y-5 pb-20 text-white">
      <h1 className="text-2xl font-black">Tables &amp; settings</h1>
      <TableEditor />
      <ClubSettings club={club.data} />
    </div>
  );
}
