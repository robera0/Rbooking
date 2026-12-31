import { Clock } from "lucide-react";
import { tx } from "@/i18n";
import { setTimeFormat } from "@/lib/timeFormat";
import { useTimeFormat } from "@/lib/useTimeFormat";

const choices = () => [
  { value: "24", short: tx("24h"), name: tx("24-hour"), example: "19:00" },
  { value: "et", short: tx("ETH"), name: tx("Ethiopian"), example: tx("{time} evening", { time: "1:00" }) },
];

// For the top bar: a small button that opens the phone's own list. The real
// select lies over it, so it works with a keyboard and a screen reader.
export default function TimeFormatSwitch({ className = "" }) {
  const format = useTimeFormat();
  const options = choices();
  return (
    <span
      className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/20 px-2.5 text-[11px] font-bold text-white transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#FF7A00] hover:border-[#FF7A00] hover:text-[#FF7A00] md:h-9 md:px-3 md:text-xs ${className}`}
    >
      <Clock size={13} aria-hidden="true" className="max-[359px]:hidden" />
      <span aria-hidden="true">{options.find((o) => o.value === format).short}</span>
      <select
        aria-label={tx("Time format")}
        value={format}
        onChange={(e) => setTimeFormat(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-[16px] text-black opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{`${o.name} (${o.example})`}</option>
        ))}
      </select>
    </span>
  );
}

// For the organizer's form, beside the times it changes.
export function TimeFormatButtons() {
  const format = useTimeFormat();
  return (
    <div role="group" aria-label={tx("Time format")} className="mb-4 flex gap-1 rounded-xl bg-[#121417] p-1">
      {choices().map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={format === o.value}
          onClick={() => setTimeFormat(o.value)}
          className={`min-h-11 flex-1 rounded-[9px] px-2 text-[13px] font-bold leading-tight transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF7A00] ${
            format === o.value ? "bg-white/[0.14] text-white" : "text-[#a3a8ae] hover:text-white"
          }`}
        >
          {o.name} <span className="whitespace-nowrap font-medium">({o.example})</span>
        </button>
      ))}
    </div>
  );
}
