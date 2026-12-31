// The whole poster, never words over it, with back and share on top.
import { useState } from "react";
import { Share } from "lucide-react";
import { tx } from "../../../src/i18n/index.js";
import { eventPath } from "../../../src/lib/eventLink.js";
import { IMAGE_WIDTH } from "../../../src/lib/imageUrl.js";
import { track } from "../../../src/insights/track.js";
import { useApp } from "../../context.js";
import { shareLink } from "../../native/device.js";
import { BackButton } from "../../ui/Page.jsx";

export function ShareEvent({ event, className }) {
  const { session } = useApp();
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const how = await shareLink({ text: event.name, url: `${session.siteUrl}${eventPath(event)}` }).catch(() => "");
    setCopied(how === "copied");
    if (how) track("share", { how: how === "copied" ? "copy" : "native", eventId: event._id });
  };
  return (
    <>
      <button type="button" className={className} aria-label={tx("Share")} onClick={share}>
        <Share size={22} aria-hidden="true" />
      </button>
      {copied && <span className="toast" role="status">{tx("Link copied")}</span>}
    </>
  );
}

export const EventButtons = ({ event }) => {
  const { nav } = useApp();
  return (
    <div className="over-buttons">
      <BackButton className="round" onClick={nav.back} />
      {event && <ShareEvent event={event} className="round" />}
    </div>
  );
};

export const posterWidth = IMAGE_WIDTH.banner;
