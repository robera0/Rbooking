import { lazy, Suspense, useState } from "react";
import { CalendarDays, Search, X } from "lucide-react";
import { QUICK_FILTERS } from "@/lib/discover";
import { dateLocale, tx } from "@/i18n";

// Downloaded the first time someone taps "Date".
const CalendarDemo = lazy(() =>
  import("@/components/ui/calendar").then((m) => ({ default: m.CalendarDemo })),
);

const chip = (active) =>
  `inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-[13px] max-[389px]:h-9 max-[389px]:gap-1.5 max-[389px]:px-3 max-[389px]:text-[12px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00] ${
    active
      ? "border-[#FF7A00] bg-[#FF7A00] text-black"
      : "border-white/10 text-gray-300 hover:border-white/25 hover:text-white"
  }`;

export default function DiscoverToolbar({ search, onSearch, filter, onFilter, date, onDate }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const picked = date instanceof Date;

  return (
    <div className="sticky top-[64px] z-30 -mx-4 border-b border-white/[0.06] bg-[#121417]/95 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-12 lg:px-12">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative w-full lg:w-96">
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="search"
            value={search || ""}
            onChange={(e) => onSearch(e.target.value)}
            placeholder={tx("Search events or places")}
            aria-label={tx("Search events or places")}
            className="h-12 w-full rounded-2xl border max-[389px]:h-11 max-[389px]:placeholder:text-sm border-white/10 bg-white/[0.04] pl-11 pr-11 text-base text-white outline-none placeholder:text-gray-500 focus:border-[#FF7A00]/70 [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearch("")}
              aria-label={tx("Clear search")}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 hover:text-white"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="relative min-w-0">
          <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {QUICK_FILTERS.map((item) => {
              const active = !picked && filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  data-step="filter"
                  data-step-name={item.key}
                  data-track={`filter-${item.key}`}
                  onClick={() => {
                    onDate("");
                    onFilter(item.key);
                  }}
                  className={chip(active)}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              aria-label={tx("Pick a date")}
              aria-expanded={calendarOpen}
              onClick={() => setCalendarOpen((open) => !open)}
              className={chip(picked)}
            >
              <CalendarDays size={15} />
              {picked ? date.toLocaleDateString(dateLocale(), { month: "short", day: "numeric" }) : tx("Date")}
            </button>
          </div>
          {calendarOpen && (
            <div className="absolute right-0 top-[120%] z-50 rounded-2xl border border-white/10 bg-[#1C1F22] p-3 shadow-2xl">
              <Suspense fallback={<div className="h-72 w-64 animate-pulse rounded-xl bg-white/[0.04]" />}>
                <CalendarDemo
                  mode="single"
                  selected={date}
                  onSelect={(value) => {
                    onDate(value || "");
                    onFilter("all");
                    setCalendarOpen(false);
                  }}
                />
              </Suspense>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
