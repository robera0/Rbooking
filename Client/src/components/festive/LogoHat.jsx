import { useEffect, useState } from "react";
import { isFestive } from "../../lib/festive/season.js";
import "./festive.css";

// It drops on once per visit, not each time the header is drawn again.
let hasDropped = false;

/** Wraps the logo picture and puts a Santa hat on it. */
export default function LogoHat({ children }) {
  const [drops] = useState(() => !hasDropped);
  useEffect(() => {
    hasDropped = true;
  }, []);
  if (!isFestive()) return children;
  return (
    <span className="festive-logo">
      {children}
      <svg className={drops ? "festive-hat festive-drop" : "festive-hat"} viewBox="0 0 62 46" aria-hidden="true">
        <path d="M8 34C10 14 24 3 37 6c11 2 17 11 18 21-5-5-9-6-12-5 3 4 5 8 6 12Z" fill="#d92d36" />
        <path d="M37 6c11 2 17 11 18 21-5-5-9-6-12-5-1-6-3-11-6-16Z" fill="#ad1f29" />
        <rect x="3" y="31" width="50" height="12" rx="6" fill="#fff" />
        <circle cx="55" cy="29" r="6.5" fill="#fff" />
      </svg>
    </span>
  );
}
