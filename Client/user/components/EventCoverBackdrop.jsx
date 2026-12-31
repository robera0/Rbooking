// A moving mosaic of every posted event's cover art for the sign-up screens.
// All covers show at once in a grid, and their tiles trade places over time.

import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useService } from "@/Context/ServiceContext";
import api from "@/Context/api/api.config";
import { eventImageUrl } from "./EventTile";

const FALLBACK_IMAGE = "/datebackground.jpg";
const TILE_COUNT = 12;
const SHUFFLE_EVERY = 2400;

/**
 * Shared tile state so the page background and the brand panel shuffle
 * together, showing the same mix of events at the same moment.
 */
export const useEventCoverSlides = (enabled = true) => {
  const { API_URL } = useService();
  const reduceMotion = useReducedMotion();

  const { data } = useQuery({
    queryKey: ["signupEventCovers"],
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const res = await api.get("/api/events");
      return res.data?.events ?? [];
    },
  });

  const slides = useMemo(() => {
    const seen = new Set();
    return (data ?? [])
      .filter((event) => {
        if (!event?._id || seen.has(event._id)) return false;
        seen.add(event._id);
        return Boolean(event?.pictures?.[0]);
      })
      .slice(0, TILE_COUNT)
      .map((event) => ({
        id: event._id,
        name: event.name,
        src: eventImageUrl(event, API_URL),
      }));
  }, [data, API_URL]);

  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (reduceMotion || slides.length < 2) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setOffset((current) => current + 1);
      }
    }, SHUFFLE_EVERY);
    return () => window.clearInterval(timer);
  }, [reduceMotion, slides.length]);

  // Rotating the DOM order makes the same posters drift into new positions.
  const positions = useMemo(
    () => Array.from({ length: TILE_COUNT }, (_, tile) => (tile + offset) % TILE_COUNT),
    [offset],
  );

  return { slides, positions, reduceMotion };
};

const EventCoverBackdrop = ({
  slides = [],
  positions = [],
  reduceMotion = false,
  variant = "page",
}) => {
  const isPanel = variant === "panel";
  const pool = slides.length
    ? slides
    : [{ id: "fallback", name: "Paysso events", src: FALLBACK_IMAGE }];
  const slots = positions.length
    ? positions
    : Array.from({ length: TILE_COUNT }, (_, tile) => tile);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#121417]"
    >
      <div className="absolute -inset-[12%] grid scale-[1.08] grid-cols-3 grid-rows-4 lg:grid-cols-4 lg:grid-rows-3">
        {slots.map((tileIndex) => {
          const cover = pool[tileIndex % pool.length];
          return (
            <motion.div
              key={`tile-${tileIndex}`}
              layout
              transition={{
                layout: {
                  duration: reduceMotion ? 0 : 0.55,
                  ease: [0.4, 0, 0.2, 1],
                },
              }}
              className="relative -m-6"
              style={{
                // Feather the whole tile (not just the photo) so every corner
                // melts into the neighbouring covers — no hard/white edges.
                maskImage:
                  "radial-gradient(ellipse 52% 52% at 50% 50%, #000 25%, transparent 88%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 52% 52% at 50% 50%, #000 25%, transparent 88%)",
                mixBlendMode: "screen",
              }}
            >
              <motion.img
                src={cover.src}
                alt=""
                onError={(imageEvent) => {
                  imageEvent.currentTarget.onerror = null;
                  imageEvent.currentTarget.src = FALLBACK_IMAGE;
                }}
                initial={{ scale: 1.05 }}
                animate={
                  reduceMotion
                    ? { scale: 1.05 }
                    : {
                        scale: [1.05, 1.16, 1.05],
                        x: ["0%", "-3%", "0%"],
                        y: ["0%", "2%", "0%"],
                      }
                }
                transition={{
                  duration: 18 + (tileIndex % 4) * 3,
                  repeat: Infinity,
                  repeatType: "mirror",
                  ease: "easeInOut",
                }}
                className="h-full w-full object-cover"
                style={{
                  filter: isPanel
                    ? "blur(3px) brightness(0.7) saturate(1.25)"
                    : "blur(1.5px) brightness(0.8) saturate(1.2)",
                }}
              />
              <div className="absolute inset-0 bg-[#121417]/35" />
            </motion.div>
          );
        })}
      </div>

      {/* Keep the copy legible on top of the artwork. */}
      <div
        className={`absolute inset-0 ${
          isPanel
            ? "bg-gradient-to-b from-black/50 via-black/60 to-black/75"
            : "bg-gradient-to-b from-[#121417]/45 via-[#121417]/35 to-[#121417]/75"
        }`}
      />
      {!isPanel && (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_35%,rgba(18,20,23,0.55)_90%)]" />
      )}
    </div>
  );
};

export default EventCoverBackdrop;
