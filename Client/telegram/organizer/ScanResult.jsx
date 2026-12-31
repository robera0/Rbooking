// What the door sees. Green only for a yes from the server, red only for its no;
// anything else is grey and says it was not checked.
import { CircleCheck, CircleHelp, CircleX } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { clockLabel } from "../../src/lib/timeFormat.js";
import { addisClock } from "../lib/events.js";

export const clockTime = (value) => clockLabel(addisClock(new Date(value).getTime()));

const TITLES = {
  admit: () => tx("Let them in"),
  refused: () => tx("Do not admit"),
  unknown: () => tx("Not checked"),
  repeat: () => tx("Already read"),
};

const ICONS = { admit: CircleCheck, refused: CircleX, unknown: CircleHelp, repeat: CircleHelp };

const sentence = (result) => {
  if (result.foreign) return tx("This is not a Paysso ticket.");
  if (result.kind === "unknown") return tx("No answer from the server. Check the connection and try again.");
  if (result.kind === "repeat") return tx("This is the code you just scanned.");
  return result.message;
};

export default function ScanResult({ result, onRecheck }) {
  const who = result.kind === "repeat" ? result.previous : result;
  const Icon = ICONS[result.kind];
  return (
    <div className={`verdict ${result.kind}`} role="status" aria-live="assertive">
      <Icon size={64} strokeWidth={1.75} aria-hidden="true" />
      <h1>{TITLES[result.kind]()}</h1>
      {result.kind === "admit" && result.count > 0 && (
        <strong className="count">
          {result.count === 1 ? tx("Admit 1 person") : tx("Admit {count} people", { count: result.count })}
        </strong>
      )}
      {who.name && <p>{[who.name, who.ticketName].filter(Boolean).join(", ")}</p>}
      {who.invitation && <p>{tx("Invitation")}</p>}
      {result.kind !== "admit" && <p>{sentence(result)}</p>}
      {result.scannedAt && <p>{tx("Entered at {time}", { time: clockTime(result.scannedAt) })}</p>}
      {result.afterFailure && <p>{tx("The earlier try may have gone through.")}</p>}
      {(result.kind === "unknown" || result.kind === "repeat") && (
        <button type="button" className="button secondary" onClick={onRecheck}>
          {tx("Check again")}
        </button>
      )}
    </div>
  );
}
