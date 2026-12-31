import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MapPin, X } from "lucide-react";
import WhenVisible from "@/components/WhenVisible";
import { tx } from "@/i18n";

const DARK_MAP = {
  border: 0,
  filter: "invert(90%) hue-rotate(180deg) brightness(95%) contrast(90%)",
};

// A small still map; tapping it opens one that can be moved.
export default function VenueMap({ embedUrl }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-step="map_open"
        data-track="venue-map"
        onClick={() => setOpen((isOpen) => !isOpen)}
        disabled={!embedUrl}
        className="relative mt-4 block h-24 w-full overflow-hidden rounded-xl bg-white/[0.03]"
        aria-label={tx("Toggle venue map")}
      >
        {embedUrl && (
          <WhenVisible className="h-full w-full">
            <iframe
              title={tx("Venue map")}
              src={embedUrl}
              loading="lazy"
              className="pointer-events-none h-full w-full"
              style={DARK_MAP}
            />
          </WhenVisible>
        )}
        <span className="absolute inset-0 bg-[#0B0C0F]/25" />
        <span className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#0B0C0F] to-transparent" />
        <span className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#FF7A00] bg-[#0B0C0F]/85 text-[#FF7A00]">
          <MapPin size={15} />
        </span>
      </button>
      <AnimatePresence>
        {open && embedUrl && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 300, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="relative overflow-hidden border-t border-white/10"
          >
            <iframe title={tx("Venue map expanded")} src={embedUrl} className="h-full w-full" style={DARK_MAP} />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={tx("Close map")}
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/80 text-white backdrop-blur"
            >
              <X size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
