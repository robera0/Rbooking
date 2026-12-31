// Shown instead of the sign-in page when we could not ask who is signed in.
import { eventService } from "@/Context/ApiEvent";
import { tx } from "@/i18n";

export default function LostConnection() {
  const { findUser } = eventService();
  return (
    <div role="alert" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-[#121417] px-8 text-center">
      <p className="max-w-xs text-[15px] leading-relaxed text-white/80">
        {tx("We couldn’t reach the server. Please check your connection and try again.")}
      </p>
      <button type="button" onClick={findUser} data-track="try-again" className="min-h-12 rounded-2xl bg-[#FF7A00] px-8 text-sm font-bold text-black active:scale-[0.97]">
        {tx("Try again")}
      </button>
    </div>
  );
}
