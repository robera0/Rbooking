import { useEffect, useMemo, useRef, useState } from "react";
import { isFestive } from "../../lib/festive/season.js";
import { hangBulbs } from "../../lib/festive/shapes.js";
import "./festive.css";

const COLORS = ["#FFB347", "#FF5A4F", "#FFE3A3", "#4FC36B", "#FF7A00"];

function Bulb({ x, y, number }) {
  const color = number % COLORS.length;
  // Switched on from left to right, then each twinkles in its own time.
  const animationDelay = `${(0.25 + number * 0.045).toFixed(2)}s, ${(1.5 + ((number * 7) % 11) * 0.37).toFixed(2)}s`;
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="festive-bulb" style={{ animationDelay: `-${((number * 1.3) % 4).toFixed(1)}s` }}>
        <rect x="-2" y="-1" width="4" height="5" rx="1" fill="#3a4540" />
        <g className="festive-lit" style={{ animationDelay }}>
          <circle cy="10" r="15" fill={`url(#festive-glow-${color})`} />
          <path d="M0 3C4.5 6 4.5 11 0 16C-4.5 11-4.5 6 0 3Z" fill={COLORS[color]} />
        </g>
      </g>
    </g>
  );
}

/** A string of Christmas lights across its parent. */
export default function Lights({ className = "" }) {
  const strip = useRef(null);
  const [width, setWidth] = useState(0);
  const shown = isFestive();

  useEffect(() => {
    if (!shown) return undefined;
    const measure = () => setWidth(Math.round(strip.current?.clientWidth ?? 0));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [shown]);

  const { wire, bulbs } = useMemo(() => hangBulbs(width), [width]);
  if (!shown) return null;
  return (
    <div ref={strip} className={`festive-lights ${className}`} aria-hidden="true">
      {width > 0 && (
        <svg viewBox={`0 0 ${width} 44`} width={width} height="44">
          <defs>
            {COLORS.map((color, index) => (
              <radialGradient key={color} id={`festive-glow-${index}`}>
                <stop offset="0" stopColor={color} stopOpacity="0.85" />
                <stop offset="0.45" stopColor={color} stopOpacity="0.4" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>
          <path className="festive-wire" d={wire} />
          {bulbs.map((bulb, number) => (
            <Bulb key={number} number={number} {...bulb} />
          ))}
        </svg>
      )}
    </div>
  );
}
