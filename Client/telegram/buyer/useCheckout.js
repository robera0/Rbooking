// Choosing a ticket and reserving it. Shared by the Telegram mini app and the
// phone app; each draws it in its own way.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { clampQuantity, isTierSoldOut } from "../../src/lib/checkout.js";
import { eventPath } from "../../src/lib/eventLink.js";
import { normalizeEthiopianPhone } from "../../src/lib/phone.js";
import { formIsOn } from "../../src/lib/registrationForm.js";
import { api } from "../api.js";
import { haptic, openLink, requestWriteAccess } from "../tg.js";
import { closedReason, onSale } from "../lib/events.js";
import { focusField } from "../ui/Field.jsx";

export const loadEvent = async (eventId) => {
  const [details, config] = await Promise.all([api(`/api/events/${eventId}`), api("/api/config")]);
  return { ...details, freeMax: config.freeTicketsPerEvent };
};

const chosenTier = (offered, tierId) =>
  offered.find((option) => option._id === tierId && !isTierSoldOut(option)) ||
  offered.find((option) => !isTierSoldOut(option));

function useReserve({ tier, quantity, phone, session, onReserved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reserve = async (attendees) => {
    setBusy(true);
    setError("");
    try {
      // Before buying, so the confirmation has somewhere to go.
      if (!session.canWrite) await requestWriteAccess();
      const { userTicket } = await api(`/api/auth/ticket/${tier._id}/purchase`, {
        method: "POST",
        body: { quantity, phone: normalizeEthiopianPhone(phone), ...(attendees && { attendees }) },
      });
      haptic("success");
      onReserved(userTicket);
    } catch (failure) {
      haptic("error");
      setError(failure.message);
      setBusy(false);
    }
  };
  return { busy, error, reserve };
}

/** `initial`: a choice made before, to start from. */
export function useCheckout({ event, tiers, freeMax, session, onReserved, initial = {} }) {
  const [tierId, setTierId] = useState(initial.tierId ?? "");
  const [wanted, setWanted] = useState(initial.quantity ?? 1);
  const [phone, setPhone] = useState(initial.phone || session.me.phone);
  const [phoneError, setPhoneError] = useState("");
  const [asking, setAsking] = useState(false);

  const offered = onSale(tiers).map((tier) => ({ ...tier, freeMax }));
  const tier = chosenTier(offered, tierId);
  const closed = closedReason(event);
  const quantity = clampQuantity(wanted, tier);
  const total = (tier?.price ?? 0) * quantity;
  // Paid tickets are not sold here when the admin has switched payment off.
  const onWebsiteOnly = total > 0 && session.paymentMode === "off";
  const { busy, error, reserve } = useReserve({ tier, quantity, phone, session, onReserved });

  const start = () => {
    if (onWebsiteOnly) return openLink(`${session.siteUrl}${eventPath(event)}`);
    if (total > 0 && !normalizeEthiopianPhone(phone)) {
      setPhoneError(tx("Enter a valid mobile number, like 0911 234 567."));
      return focusField("phone");
    }
    if (formIsOn(event.registrationForm)) return setAsking(true);
    reserve();
  };
  const chooseTier = (id) => {
    setTierId(id);
    setWanted(1);
  };
  const changePhone = (value) => {
    setPhone(value);
    setPhoneError("");
  };

  return { offered, tier, closed, quantity, total, onWebsiteOnly, phone, changePhone, phoneError, asking, setAsking, busy, error, chooseTier, setWanted, reserve, start };
}
