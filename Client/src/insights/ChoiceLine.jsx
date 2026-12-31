// The line on a settings page where the visitor can change their mind.
import { useEffect, useState } from "react";
import { tx } from "../i18n/index.js";
import { CHOICE_EVENT, getChoice, setChoice } from "./choice.js";
import { browserSaysNo } from "./consentRules.js";

export default function ChoiceLine({ className = "", buttonClass = "" }) {
  const refused = browserSaysNo(navigator);
  const [off, setOff] = useState(() => refused || getChoice() === "no");
  // The answer can change from the notice or another tab.
  useEffect(() => {
    const read = () => setOff(refused || getChoice() === "no");
    window.addEventListener(CHOICE_EVENT, read);
    return () => window.removeEventListener(CHOICE_EVENT, read);
  }, [refused]);
  const toggle = () => {
    setChoice(off ? "ok" : "no");
    setOff(!off);
  };
  return (
    <p data-insights-choice className={className || "flex flex-wrap items-center justify-center gap-x-3 px-4 py-2 text-[13px] text-gray-400"}>
      <span>{off ? tx("Visit counting is off") : tx("Visit counting is on")}</span>
      {!refused && (
        <button type="button" onClick={toggle} className={buttonClass || "min-h-11 font-semibold text-[#FF9D3D]"}>
          {off ? tx("Turn on") : tx("Turn off")}
        </button>
      )}
    </p>
  );
}
