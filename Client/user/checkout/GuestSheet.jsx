import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import GuestDetails from "@/components/GuestDetails";
import { firstGuestProblem } from "@/lib/registrationForm";
import { tx } from "@/i18n";

// Events with a form collect one set of answers per ticket before reserving.
export default function GuestSheet({ fields, quantity, guests, onChange, onClose, onDone, busy }) {
  const [problem, setProblem] = useState(null);

  // Freeze the page behind the sheet so only the sheet itself can scroll.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const submit = () => {
    const found = firstGuestProblem(fields, guests, quantity);
    setProblem(found);
    if (found) {
      document
        .getElementById(`guest-${found.person - 1}-${found.fieldId}`)
        ?.scrollIntoView({ block: "center" });
      return;
    }
    onDone(guests.slice(0, quantity));
  };

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-black/60 backdrop-blur-md sm:items-center sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx("Guest details")}
        className="max-h-[92dvh] w-full max-w-[440px] space-y-5 overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0A0A0B] p-6 text-[#F4F4F5] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{tx("Guest details")}</h2>
          <button
            type="button"
            aria-label={tx("Close")}
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/5"
          >
            <X size={18} />
          </button>
        </div>
        <GuestDetails fields={fields} quantity={quantity} guests={guests} onChange={onChange} problem={problem} />
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#FF7A00] text-sm font-bold text-black disabled:opacity-70"
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          {tx("Continue")}
        </button>
      </div>
    </div>,
    document.body,
  );
}
