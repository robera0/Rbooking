import { Globe } from "lucide-react";
import { getLanguage, setLanguage } from "@/i18n";

// Shows the language you would switch to, written in that language.
export default function LanguageSwitch({ className = "" }) {
  const amharic = getLanguage() === "am";
  return (
    <button
      type="button"
      data-step="language"
      data-step-to={amharic ? "en" : "am"}
      lang={amharic ? "en" : "am"}
      aria-label={amharic ? "Switch to English" : "ወደ አማርኛ ቀይር"}
      onClick={() => setLanguage(amharic ? "en" : "am")}
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/20 px-2.5 text-[11px] font-bold text-white transition-colors hover:border-[#FF7A00] hover:text-[#FF7A00] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00] md:h-9 md:px-3 md:text-xs ${className}`}
    >
      <Globe size={13} className="max-[359px]:hidden" />
      {amharic ? "EN" : "አማ"}
    </button>
  );
}
