// The calendar is only built when someone opens it, so visitors don't
// download the date picker library just to browse events.
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DateCalendar } from "@mui/x-date-pickers/DateCalendar";
import { PickerDay } from "@mui/x-date-pickers/PickerDay";
import dayjs from "dayjs";
import { useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { useEventList } from "@/lib/useEventLists";
import { dateLocale, tx } from "@/i18n";
import { venueNameOf } from "@/lib/eventLabels";
import { eventPath } from "@/lib/eventLink";
import { clockLabel } from "@/lib/timeFormat";
import { useTimeFormat } from "@/lib/useTimeFormat";

const orangeTheme = createTheme({
  palette: {
    mode: "dark",
    primary: {
      main: "#FF7A00",
      light: "#FF9A40",
      dark: "#CC6200",
      contrastText: "#000000",
    },
    background: { default: "#121417", paper: "#1C1F22" },
    text: { primary: "#FFFFFF", secondary: "#9CA3AF" },
  },
  components: {
    MuiPickersCalendarHeader: {
      styleOverrides: {
        root: { color: "#FF7A00", paddingLeft: "16px", paddingRight: "16px" },
        label: {
          color: "#FF7A00",
          fontWeight: 900,
          textTransform: "uppercase",
          letterSpacing: "0.1em",
          fontSize: "0.75rem",
        },
        switchViewButton: { color: "#FF7A00" },
      },
    },
    MuiPickersArrowSwitcher: {
      styleOverrides: {
        button: {
          color: "#FF7A00",
          "&:hover": { backgroundColor: "rgba(255,122,0,0.1)" },
        },
      },
    },
    MuiDayCalendar: {
      styleOverrides: {
        weekDayLabel: {
          color: "#6B7280",
          fontWeight: 900,
          textTransform: "uppercase",
          fontSize: "0.65rem",
        },
      },
    },
    MuiPickersDay: {
      styleOverrides: {
        root: {
          color: "#FFFFFF",
          fontSize: "0.75rem",
          fontWeight: 700,
          "&:hover": {
            backgroundColor: "rgba(255,122,0,0.1)",
            border: "1px solid rgba(255,122,0,0.3)",
          },
          "&.Mui-selected": {
            backgroundColor: "#FF7A00 !important",
            color: "#000000 !important",
            fontWeight: 900,
          },
        },
        today: {
          border: "1px dashed #FF7A00 !important",
        },
      },
    },
  },
});

// ─── Calendar Sidebar Component ─────────────────────────────────────────────
const CalendarSidebar = ({ setIsOpen }) => {
  useTimeFormat();
  const { events } = useEventList();
  const [selectedDate, setSelectedDate] = useState(dayjs());

  const eventsOnSelectedDate =
    events?.events?.filter((ev) => {
      if (!ev?.dates?.start?.localDate) return false;
      return dayjs(ev.dates.start.localDate).isSame(selectedDate, "day");
    }) || [];

  const ServerDay = (props) => {
    const { day, outsideCurrentMonth, ...other } = props;
    const hasEvent = events?.events?.some((ev) => {
      if (!ev?.dates?.start?.localDate) return false;
      return dayjs(ev.dates.start.localDate).isSame(day, "day");
    });

    return (
      <div className="relative">
        <PickerDay
          {...other}
          outsideCurrentMonth={outsideCurrentMonth}
          day={day}
        />
        {hasEvent && !outsideCurrentMonth && (
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full scale-[1.3] pointer-events-none"
            style={{ stroke: "#ffb3c6", zIndex: 10 }}
          >
            <path
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M 50 15 C 75 10, 90 30, 85 60 C 80 85, 40 90, 20 75 C 5 60, 15 25, 40 15 C 65 5, 95 30, 80 70"
            />
          </svg>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#121417]">
      <div className="p-6 border-b border-white/[0.04] flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black uppercase text-white tracking-tight">
            {tx("Event")} <span className="text-[#FF7A00]">{tx("Calendar")}</span>
          </h2>
          <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-1">
            {tx("Discover what's happening")}
          </p>
        </div>
        <button
          onClick={() => setIsOpen(false)}
          className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.03] text-gray-500 hover:text-white hover:bg-white/[0.1] transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      <div className="p-6 border-b border-white/[0.04]">
        <ThemeProvider theme={orangeTheme}>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <DateCalendar
              value={selectedDate}
              onChange={(newDate) => setSelectedDate(newDate)}
              slots={{ day: ServerDay }}
              sx={{
                width: "100%",
                "& .MuiPickersCalendarHeader-root": { padding: 0 },
              }}
            />
          </LocalizationProvider>
        </ThemeProvider>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        <h3 className="text-[11px] font-black uppercase tracking-widest text-gray-400 mb-4">
          {tx("Events on")} {selectedDate.toDate().toLocaleDateString(dateLocale(), { month: "long", day: "numeric", year: "numeric" })}
        </h3>
        {eventsOnSelectedDate.length > 0 ? (
          eventsOnSelectedDate.map((ev) => (
            <Link
              to={
                ev?.tickets?.length > 0
                  ? `${eventPath(ev)}/tickets/${ev.tickets[0]?._id}`
                  : eventPath(ev)
              }
              key={ev._id}
              onClick={() => setIsOpen(false)}
              className="block bg-[#1A1D20] p-4 rounded-2xl border border-white/[0.04] hover:border-[#FF7A00]/50 transition-all"
            >
              <h4 className="text-sm font-black text-white">{ev.name}</h4>
              <p className="text-[10px] text-gray-500 uppercase mt-1">
                {venueNameOf(ev) || "TBA"} •{" "}
                {clockLabel(ev.dates?.start?.localTime) || "TBA"}
              </p>
            </Link>
          ))
        ) : (
          <div className="text-center py-10 bg-white/[0.02] rounded-2xl border border-dashed border-white/[0.1]">
            <p className="text-[11px] text-gray-500 uppercase font-black tracking-widest">
              {tx("No events on this day")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default CalendarSidebar;
