// 24-hour or Ethiopian time. Kept on this phone; nothing saved changes.
import { tx } from "../../src/i18n/index.js";
import { setTimeFormat } from "../../src/lib/timeFormat.js";
import { useTimeFormat } from "../../src/lib/useTimeFormat.js";

export default function TimeFormat() {
  const format = useTimeFormat();
  return (
    <div className="segments" role="group" aria-label={tx("Time format")}>
      {[
        ["24", tx("24-hour"), "19:00"],
        ["et", tx("Ethiopian"), tx("{time} evening", { time: "1:00" })],
      ].map(([value, name, example]) => (
        <button key={value} type="button" aria-pressed={format === value} onClick={() => setTimeFormat(value)}>
          {name} <small>({example})</small>
        </button>
      ))}
    </div>
  );
}
