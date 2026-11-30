import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { useAddonConfig } from "./extras.api";
import { canOrderExtras } from "./extrasEligibility";

// Entry point to the extras page; renders nothing when no extra is on offer.
export default function ExtrasLink({ eventId, event, className = "" }) {
  const { data } = useAddonConfig();
  if (!data?.anyAvailable || !canOrderExtras(event)) return null;
  return (
    <Link
      to={`/admin/events/${eventId}/extras`}
      className={`px-6 py-4 border border-white/10 text-gray-300 hover:border-[#FF7A00] hover:text-[#FF7A00] text-[10px] md:text-xs font-black uppercase tracking-widest rounded-full transition-all flex items-center gap-2 ${className}`}
    >
      <Package size={16} strokeWidth={3} />
      Extras
    </Link>
  );
}
