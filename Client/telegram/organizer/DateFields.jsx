// The phone's own date picker, and a list of times in the chosen format (a
// phone's time picker cannot show Ethiopian time). Times are Addis Ababa time.
import { tx } from "../../src/i18n/index.js";
import { timeOptions } from "../../src/lib/eventForm.js";
import { clockLabel } from "../../src/lib/timeFormat.js";
import { useTimeFormat } from "../../src/lib/useTimeFormat.js";
import TimeFormat from "../ui/TimeFormat.jsx";
import { inputProps, Problem } from "../ui/Field.jsx";

// Empty, phones show nothing in these and computers show today, so the hint is ours.
const Picker = ({ hint, value, onChange, ...input }) => (
  <span className={value ? "picker" : "picker empty"} data-hint={hint}>
    <input {...input} value={value} onChange={(e) => onChange(e.target.value)} />
  </span>
);

const TIMES = timeOptions(15);
// The Ethiopian day starts at 6 in the morning.
const DAWN = TIMES.indexOf("06:00");
const timesFor = (format, value) => {
  const all = !value || TIMES.includes(value) ? TIMES : [...TIMES, value].sort();
  return format === "et" ? [...all.filter((t) => t >= TIMES[DAWN]), ...all.filter((t) => t < TIMES[DAWN])] : all;
};

function TimeSelect({ value, onChange, ...input }) {
  const format = useTimeFormat();
  return (
    <select {...input} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        {tx("Pick a time")}
      </option>
      {timesFor(format, value).map((time) => (
        <option key={time} value={time}>
          {/* The 24-hour time helps while choosing; the closed box is too narrow for it. */}
          {format === "et" && time !== value ? `${clockLabel(time, "et")} (${time})` : clockLabel(time, format)}
        </option>
      ))}
    </select>
  );
}

function Moment({ id, title, date, time, dateLabel, timeLabel, error, disabled, min, onDate, onTime }) {
  return (
    <fieldset className="field" disabled={disabled}>
      <legend>{title}</legend>
      <div className="pair">
        <Picker {...inputProps(id, error)} type="date" hint={tx("Pick a date")} aria-label={dateLabel} min={min} value={date} onChange={onDate} />
        <TimeSelect {...inputProps(`${id}-time`, error)} aria-label={timeLabel} value={time} onChange={onTime} />
      </div>
      <Problem id={id} error={error} />
    </fieldset>
  );
}

const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

export default function DateFields({ form, onChange, errors = {}, disabled = false, fromToday = false }) {
  const min = fromToday ? today() : undefined;
  return (
    <>
      <TimeFormat />
      <Moment
        id="f-start"
        title={tx("Starts")}
        dateLabel={tx("Start date")}
        timeLabel={tx("Start time")}
        date={form.startD}
        time={form.startT}
        error={errors.start}
        disabled={disabled}
        min={min}
        onDate={(startD) => onChange({ startD })}
        onTime={(startT) => onChange({ startT })}
      />
      <Moment
        id="f-end"
        title={tx("Ends")}
        dateLabel={tx("End date")}
        timeLabel={tx("End time")}
        date={form.endD}
        time={form.endT}
        error={errors.end}
        disabled={disabled}
        min={form.startD || min}
        onDate={(endD) => onChange({ endD })}
        onTime={(endT) => onChange({ endT })}
      />
    </>
  );
}
