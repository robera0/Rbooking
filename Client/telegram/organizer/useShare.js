// Sending an event to a chat, group or channel, for organizers and buyers.
import { useState } from "react";
import { track } from "../../src/insights/track.js";
import { api } from "../api.js";
import { canShareMessage, openTelegramLink, shareMessage } from "../tg.js";
import { shareRoute } from "./share.js";

export function useShare(eventId, as) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const share = async () => {
    setBusy(true);
    setError("");
    try {
      const route = shareRoute(await api(`/api/telegram/events/${eventId}/share`, { method: "POST", as }), canShareMessage());
      if (route.kind === "prepared") shareMessage(route.id);
      else openTelegramLink(route.url);
      track("share", { how: "telegram", eventId });
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };
  return { busy, error, share };
}
