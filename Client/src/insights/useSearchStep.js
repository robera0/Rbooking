// Counts a search once the person stops typing, with how many it found.
import { useEffect, useRef } from "react";
import { track } from "./track.js";

export function useSearchStep(term, results, ready = true) {
  const sent = useRef("");
  useEffect(() => {
    const text = String(term ?? "").trim();
    if (!ready || text.length < 2 || text === sent.current) return undefined;
    const timer = setTimeout(() => {
      sent.current = text;
      track("search", { term: text, results });
    }, 900);
    return () => clearTimeout(timer);
  }, [term, results, ready]);
}
