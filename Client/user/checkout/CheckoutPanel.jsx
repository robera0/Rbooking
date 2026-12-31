import { useSiteLimits } from "@/lib/useSiteLimits";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Loader2, MoveRight } from "lucide-react";
import { clampQuantity, formatBirr, isTierSoldOut } from "@/lib/checkout";
import { normalizeEthiopianPhone } from "@/lib/phone";
import { clearDraft, localPhone, readDraft, saveDraft } from "@/lib/orderDraft";
import { eventService } from "@/Context/ApiEvent";
import { formIsOn } from "@/lib/registrationForm";
import { isEventPassed8Hours } from "@/lib/eventEnded";
import TicketPicker from "./TicketPicker";
import GuestSheet from "./GuestSheet";
import { useReferral } from "./useReferral";
import { useReserveTicket } from "./useReserveTicket";
import { tx } from "@/i18n";

function TotalBar({ quantity, total, label, disabled, busy, gradient, onClick }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className={disabled ? "hidden" : "min-w-0"} aria-live="polite">
        {!disabled && (
          <>
            <p className="text-[12px] text-gray-400">
              {tx(quantity > 1 ? "{count} tickets" : "{count} ticket", { count: quantity })}
            </p>
            <p className="text-xl font-black text-white">{formatBirr(total)}</p>
          </>
        )}
      </div>
      <button
        type="button"
        data-track="reserve"
        disabled={disabled || busy}
        onClick={onClick}
        className={`flex h-12 items-center justify-center gap-2 rounded-2xl px-6 text-sm font-black text-black disabled:cursor-not-allowed ${disabled ? "min-w-0 flex-1 !text-gray-300" : "min-w-[180px] shrink-0"}`}
        style={{ background: gradient }}
      >
        {busy ? <Loader2 size={18} className="animate-spin" /> : label}
        {!busy && !disabled && <MoveRight size={16} />}
      </button>
    </div>
  );
}

function ReferralField({ referral }) {
  const [open, setOpen] = useState(Boolean(referral.code));
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-[13px] font-semibold text-[#FF9D3D] lg:min-h-7">
        {tx("Have a referral code?")}
      </button>
    );
  }
  return (
    <div className="space-y-1">
      <label htmlFor="referral-code" className="block text-[12px] text-gray-400">
        {tx("Referral code (optional)")}
      </label>
      <input
        id="referral-code"
        name="referral-code"
        value={referral.code}
        maxLength={20}
        onChange={(e) => referral.setCode(e.target.value)}
        placeholder="ABEL25"
        className="h-12 w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 text-base font-bold uppercase tracking-widest outline-none focus:border-[#FF7A00]"
      />
      {referral.check.state === "valid" && (
        <p className="text-[12px] font-semibold text-green-400">{tx("Code applied:")} {referral.check.name}</p>
      )}
      {referral.check.state === "invalid" && (
        <p className="text-[12px] text-gray-400">{tx("We don’t know this code. You can still buy without it.")}</p>
      )}
    </div>
  );
}

export default function CheckoutPanel({
  event,
  eventId,
  tiers,
  activeTicket,
  onSelectTier,
  closed,
  isLoggedIn,
  showAvailability,
  theme,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile, findUser } = eventService();
  const [checkingUser, setCheckingUser] = useState(false);
  // What was chosen before being sent to sign in.
  const [draft] = useState(() => readDraft(eventId));
  const [wanted, setWanted] = useState(draft?.quantity ?? 1);
  const [typedPhone, setTypedPhone] = useState(draft?.phone || null);
  const phone = typedPhone ?? localPhone(userProfile?.user?.phone);
  const [phoneAsked, setPhoneAsked] = useState(false);
  const phoneError = phoneAsked && phone.trim() ? tx("Enter a valid mobile number, like 0911 234 567.") : "";
  const [guests, setGuests] = useState([]);
  const [askingGuests, setAskingGuests] = useState(false);
  const phoneRef = useRef(null);
  const draftTicketId = draft?.ticketId;
  useEffect(() => {
    if (draftTicketId) onSelectTier(draftTicketId);
  }, [draftTicketId, onSelectTier]);
  const referral = useReferral(eventId);
  const { reserve, isReserving } = useReserveTicket({ eventId, eventName: event?.name });

  // If the picked type has sold out, fall back to the first one still on sale.
  const { freeTicketsPerEvent, holdMinutes } = useSiteLimits();
  const offered = tiers.map((t) => ({ ...t, freeMax: freeTicketsPerEvent }));
  const tier =
    offered.find((t) => t._id === activeTicket?._id && !isTierSoldOut(t)) ||
    offered.find((t) => !isTierSoldOut(t));
  const unavailable = closed || !tier;
  const ended = isEventPassed8Hours(event);
  const quantity = clampQuantity(wanted, tier);
  const total = (tier?.price ?? 0) * quantity;
  const needsForm = formIsOn(event?.registrationForm);

  const send = (attendees) =>
    reserve({
      tier,
      quantity,
      phone: normalizeEthiopianPhone(phone),
      attendees,
      referralCode: referral.appliedCode,
    });

  // Someone whose sign-in could not be checked yet is asked about again first.
  const mayGoOn = async () => {
    if (isLoggedIn) return true;
    setCheckingUser(true);
    const { user, lost } = await findUser();
    setCheckingUser(false);
    if (user) return true;
    if (lost) {
      toast.error(tx("We couldn’t reach the server. Please check your connection and try again."), { id: "lost" });
      return false;
    }
    saveDraft({ eventId, ticketId: tier?._id, quantity, phone });
    navigate("/login", { state: { from: location } });
    return false;
  };

  const handleReserve = async () => {
    if (!(await mayGoOn())) return;
    if (!normalizeEthiopianPhone(phone)) {
      setPhoneAsked(true);
      phoneRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      phoneRef.current?.focus({ preventScroll: true });
      return;
    }
    clearDraft();
    if (needsForm) {
      setAskingGuests(true);
      return;
    }
    send();
  };

  const bar = (
    <TotalBar
      quantity={quantity}
      total={total}
      disabled={unavailable}
      busy={isReserving || checkingUser}
      gradient={theme.ctaGradient}
      onClick={handleReserve}
      label={unavailable ? (ended ? tx("Ended") : tx("Sold out")) : total === 0 ? tx("Get free ticket") : quantity > 1 ? tx("Reserve tickets") : tx("Reserve ticket")}
    />
  );

  return (
    <div className="space-y-4 lg:space-y-2.5">
      <h2 className="text-base font-bold text-white">{tx("Select tickets")}</h2>
      <TicketPicker
        tiers={offered}
        selectedId={tier?._id}
        closed={closed}
        ended={ended}
        quantity={quantity}
        accent={theme.accentColor}
        showAvailability={showAvailability}
        onQuantity={setWanted}
        onSelect={(id) => {
          onSelectTier(id);
          setWanted(1);
        }}
      />
      {!unavailable && (
        <>
          <div className="space-y-1">
            <label htmlFor="buyer-phone" className="block text-[12px] text-gray-400">
              {tx("Your phone number")}
            </label>
            <input
              id="buyer-phone"
              name="buyer-phone"
              ref={phoneRef}
              type="tel"
              autoComplete="tel"
              placeholder="0911 234 567"
              value={phone}
              onChange={(e) => {
                setTypedPhone(e.target.value.replace(/[^\d+\s]/g, ""));
                setPhoneAsked(false);
              }}
              aria-invalid={Boolean(phoneError)}
              className={`h-12 w-full rounded-2xl border bg-white/[0.03] px-4 text-base font-bold outline-none focus:border-[#FF7A00] ${phoneError ? "border-red-500/60" : "border-white/10"}`}
            />
            {phoneAsked && !phone.trim() && (
              <p role="status" className="text-[12px] text-[#FF9D3D]">{tx("One last thing: the number we can reach you on.")}</p>
            )}
            {phoneError && <p role="alert" className="text-[12px] text-red-400">{phoneError}</p>}
          </div>
          <ReferralField referral={referral} />
          {total > 0 && (
            <p className="text-[12px] leading-relaxed text-gray-500">
              {tx("Next you’ll see the account to send the money to. We hold your tickets for {minutes} minutes.", { minutes: holdMinutes })}
            </p>
          )}
        </>
      )}

      {/* Desktop: the total sits under the form and stays in view when the
          ticket panel is taller than the screen. */}
      <div className="-mb-5 hidden border-t border-white/[0.08] bg-[#101012] py-3 lg:sticky lg:bottom-0 lg:z-10 lg:block">{bar}</div>

      {/* Phone and tablet: the total stays on screen, above the bottom menu. */}
      {createPortal(
        <div data-bottom-bar className="fixed inset-x-0 bottom-[104px] z-[54] mx-auto w-[92%] max-w-[420px] rounded-2xl border border-white/10 bg-[#1A1C1E]/95 p-3 backdrop-blur-xl md:bottom-4 lg:hidden">
          {bar}
        </div>,
        document.body,
      )}

      {askingGuests && (
        <GuestSheet
          fields={event.registrationForm.fields}
          quantity={quantity}
          guests={guests}
          onChange={setGuests}
          busy={isReserving}
          onClose={() => setAskingGuests(false)}
          onDone={send}
        />
      )}
    </div>
  );
}
