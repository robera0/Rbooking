import { dateLocale, tx } from "@/i18n";

export default function NightPicker({ nights, value, onChange }) {
  return (
    <div role="group" aria-label={tx("Choose a night")} className="flex gap-2 overflow-x-auto pb-2">
      {nights.map((night) => {
        const date = new Date(`${night}T12:00:00`);
        const active = night === value;
        return (
          <button
            key={night}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(night)}
            className={`flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border-2 text-center transition ${
              active ? "border-[#FF7A00] bg-[#FF7A00]/10" : "border-white/[0.08] hover:border-white/25"
            }`}
          >
            <span className="text-[11px] text-gray-400">{date.toLocaleDateString(dateLocale(), { weekday: "short" })}</span>
            <span className="text-lg font-black">{date.getDate()}</span>
          </button>
        );
      })}
    </div>
  );
}
