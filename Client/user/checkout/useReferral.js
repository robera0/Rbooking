import { useEffect, useState } from "react";
import api from "@/Context/api/api.config";
import { readRef } from "@/lib/referral";

// Starts from a remembered ?ref= link and checks the code with the server.
export function useReferral(eventId) {
  const [code, setCode] = useState(() => readRef(window.localStorage));
  const [check, setCheck] = useState({ state: "idle", name: "" });

  useEffect(() => {
    const trimmed = code.trim();
    setCheck({ state: "idle", name: "" });
    if (!eventId || trimmed.length < 3) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(
          `/api/events/${eventId}/referral/${encodeURIComponent(trimmed)}`,
        );
        if (cancelled) return;
        setCheck(
          res.data?.valid
            ? { state: "valid", name: res.data.name }
            : { state: "invalid", name: "" },
        );
      } catch {
        // The code is optional, so a failed check never blocks the purchase.
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, eventId]);

  return {
    code,
    setCode: (value) => setCode(value.replace(/[^A-Za-z0-9_-]/g, "")),
    check,
    appliedCode: check.state === "valid" ? code.trim().toUpperCase() : null,
  };
}
