import { CalendarDays, ChevronLeft, ScanLine, Ticket, UserRound } from "lucide-react";
import LogoHat from "../../src/components/festive/LogoHat.jsx";
import { tx } from "../../src/i18n/index.js";

export function Header({ onBack, onHome, language, onLanguage, mode, onMode }) {
  return (
    <header className="top">
      {onBack ? (
        <button type="button" className="link" onClick={onBack}>
          <ChevronLeft size={22} aria-hidden="true" />
          {tx("Back")}
        </button>
      ) : (
        <button type="button" className="brand" aria-label={tx("Paysso, home")} onClick={onHome}>
          <LogoHat>
            <img src="/P_logo.svg" alt="" />
          </LogoHat>
          Paysso
        </button>
      )}
      <span className="row">
        {onMode && (
          <button type="button" className="switch" onClick={onMode}>
            {mode === "organizer" ? tx("Buy tickets") : tx("Organizer")}
          </button>
        )}
        <button type="button" className="link muted" data-step="language" data-step-to={language === "am" ? "en" : "am"} data-track="language" onClick={() => onLanguage(language === "am" ? "en" : "am")}>
          {language === "am" ? "English" : "አማርኛ"}
        </button>
      </span>
    </header>
  );
}

export function TabBar({ mode, active, onSelect }) {
  const tabs =
    mode === "organizer"
      ? [
          ["orgEvents", tx("Events"), CalendarDays],
          ["scan", tx("Scan"), ScanLine],
          ["account", tx("Account"), UserRound],
        ]
      : [
          ["events", tx("Events"), CalendarDays],
          ["tickets", tx("My tickets"), Ticket],
          ["account", tx("Account"), UserRound],
        ];
  return (
    <nav className="tabs">
      {tabs.map(([name, label, Icon]) => (
        <button key={name} type="button" data-track={`tab-${name}`} aria-current={active === name ? "page" : undefined} onClick={() => onSelect(name)}>
          <Icon size={24} strokeWidth={active === name ? 2.25 : 1.75} aria-hidden="true" />
          {label}
        </button>
      ))}
    </nav>
  );
}

