// A link that opens the event here in the mini app, from anywhere it is pasted.
import { useState } from "react";
import { Check, Link } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { track } from "../../src/insights/track.js";
import { copyText } from "../lib/copyText.js";
import { eventAppLink } from "../lib/route.js";

const COPIED_MS = 2500;

export default function CopyLink({ event, linkStart }) {
  const [state, setState] = useState("");
  const link = eventAppLink(event, linkStart, window.location.origin);
  const copy = async () => {
    const copied = await copyText(link);
    setState(copied ? "copied" : "failed");
    if (!copied) return;
    track("share", { how: "copy", eventId: event._id });
    setTimeout(() => setState(""), COPIED_MS);
  };
  const Icon = state === "copied" ? Check : Link;
  return (
    <>
      <button type="button" className="pill-button" data-track="copy-event-link" onClick={copy}>
        <Icon size={18} aria-hidden="true" />
        <span aria-live="polite">{state === "copied" ? tx("Link copied") : tx("Copy link")}</span>
      </button>
      {state === "failed" && (
        <label className="link-box">
          {tx("Press and hold the link to copy it")}
          <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} />
        </label>
      )}
    </>
  );
}
