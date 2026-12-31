import { CalendarDays, ScanLine, Ticket, UserRound } from "lucide-react";
import { tx } from "../../src/i18n/index.js";

const tabsOf = (mode) =>
  mode === "organizer"
    ? [["orgEvents", tx("Events"), CalendarDays], ["scan", tx("Scan"), ScanLine], ["account", tx("Account"), UserRound]]
    : [["events", tx("Events"), CalendarDays], ["tickets", tx("Tickets"), Ticket], ["account", tx("Account"), UserRound]];

export default function TabBar({ mode, active, hidden, onSelect }) {
  return (
    <nav className="tabs" {...(hidden && { inert: "" })}>
      {tabsOf(mode).map(([name, label, Icon]) => (
        <button key={name} type="button" data-track={`tab-${name}`} aria-current={active === name ? "page" : undefined} onClick={() => onSelect(name)}>
          <Icon size={25} strokeWidth={1.8} aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  );
}
