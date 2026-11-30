import { eventDisplayStatus } from "./extras/eventDisplayStatus";

// Status shown in the event list. The rule (status first, capacity last) lives
// in eventDisplayStatus; Sold Out comes from the sales figures, so an event
// flips to Sold Out the moment its last ticket goes.
const STATUS_BADGE = {
  live: "app-success-soft app-success-border app-success",
  sold_out: "bg-red-500/10 border-red-500/30 text-red-400",
  cancelled: "bg-red-500/10 border-red-500/30 text-red-400",
  deleted: "bg-red-500/10 border-red-500/30 text-red-400",
  postponed: "bg-yellow-500/10 border-yellow-500/30 text-yellow-400",
  draft: "bg-gray-500/10 border-gray-500/30 text-gray-400",
  ended: "bg-white/5 border-white/10 text-gray-400",
  archived: "bg-white/5 border-white/10 text-gray-500",
};

const EventStatusBadge = ({ event }) => {
  const sales = event?.sales;
  const { key, label } = eventDisplayStatus(event);

  return (
    <div className="w-full">
      <div
        className={`w-full h-8 flex justify-center items-center rounded-md border ${STATUS_BADGE[key]}`}
      >
        <h1 className="font-black text-[10px] uppercase tracking-widest">
          {label}
        </h1>
      </div>
      {key === "live" && sales?.soldOutTypes?.length > 0 && (
        <p className="mt-1 text-[10px] text-gray-500">
          {sales.soldOutTypes.join(", ")} sold out
        </p>
      )}
    </div>
  );
};

export default EventStatusBadge;
