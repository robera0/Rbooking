import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Package } from "lucide-react";

// Shown after a successful publish. Optional: "Maybe later" goes straight to
// the events list.
export default function ExtrasPrompt({ eventId }) {
  const navigate = useNavigate();
  // Portaled to <body>: an animated page ancestor would otherwise become the
  // containing block of `fixed` and push the dialog off screen.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-3xl border border-white/[0.08] bg-[#1C1F22] p-6 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF7A00]/10 text-[#FF9A3D]">
          <Package className="h-6 w-6" />
        </span>
        <h2 className="mt-4 text-xl font-black uppercase tracking-tighter text-white">Your event is live</h2>
        <p className="mt-2 text-sm text-gray-400">
          Want wristbands or gate staff for the door? You can order them now or any time from the event list.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => navigate(`/admin/events/${eventId}/extras`)}
            className="h-12 rounded-full bg-[#FF7A00] text-[11px] font-black uppercase tracking-widest text-white hover:bg-white hover:text-[#FF7A00]"
          >
            Order wristbands or gate staff
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/events")}
            className="h-12 rounded-full border border-white/10 text-[11px] font-black uppercase tracking-widest text-gray-400 hover:text-white"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
