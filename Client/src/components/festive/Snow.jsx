import { useEffect, useRef } from "react";
import { isFestive } from "../../lib/festive/season.js";
import { startSnow } from "../../lib/festive/snowfall.js";
import "./festive.css";

const wantsCalm = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Christmas snow over the page, settling on the element in `cardRef`. */
export default function Snow({ cardRef }) {
  const canvas = useRef(null);
  const shown = isFestive() && !wantsCalm();
  useEffect(() => (shown ? startSnow(canvas.current, () => cardRef.current) : undefined), [shown, cardRef]);
  return shown ? <canvas ref={canvas} className="festive-snow" aria-hidden="true" /> : null;
}
