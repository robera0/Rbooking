import { useEffect, useState, useSyncExternalStore } from "react";
import { ScanLine } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { canScanWithTelegram, haptic, scanWithTelegram } from "../tg.js";
import { BottomButton } from "../ui/BottomButton.jsx";
import { Empty } from "../ui/States.jsx";
import Camera from "./Camera.jsx";
import ScanResult, { clockTime } from "./ScanResult.jsx";
import { createScanSession } from "./scanSession.js";

// One for the app's lifetime, so the last scans survive changing tabs.
const session = createScanSession((payload) =>
  api("/api/auth/tickets/qr", { method: "PATCH", body: payload, as: "organizer" }),
);

const HISTORY_WORDS = {
  admit: () => tx("Entered"),
  refused: () => tx("Refused"),
  unknown: () => tx("Not checked"),
};

// Grey for unchecked: it is neither a yes nor a no.
const HISTORY_STYLES = { admit: "good", refused: "error", unknown: "muted" };

function History({ scans }) {
  if (scans.length === 0) return null;
  return (
    <section>
      <h2>{tx("Last scans")}</h2>
      <div className="group" data-private>
        {scans.map((scan) => (
        <div key={scan.id} className="item">
          <span>{scan.name || (scan.foreign ? tx("Unknown code") : tx("Ticket"))}</span>
          <span className={HISTORY_STYLES[scan.kind]}>
            {HISTORY_WORDS[scan.kind]()} {clockTime(scan.at)}
          </span>
        </div>
        ))}
      </div>
    </section>
  );
}

export default function Scan() {
  const { phase, result, history } = useSyncExternalStore(session.subscribe, session.getState);
  const [camera, setCamera] = useState(false);

  useEffect(() => {
    if (result) haptic(result.kind === "admit" ? "success" : "error");
  }, [result]);

  const read = (code) => {
    setCamera(false);
    session.read(code);
  };
  const next = () => {
    session.next();
    if (canScanWithTelegram()) scanWithTelegram(tx("Point at the ticket’s QR code"), read, () => setCamera(true));
    else setCamera(true);
  };

  return (
    <>
      {phase === "sending" && <div className="verdict unknown" role="status">{tx("Checking…")}</div>}
      {result && <ScanResult result={result} onRecheck={() => session.recheck()} />}
      {phase === "idle" && !camera && (
        <Empty icon={ScanLine} title={tx("Scan tickets at the door")} text={tx("Point at the ticket’s QR code")} />
      )}
      {camera && <Camera onCode={read} onClose={() => setCamera(false)} />}
      <History scans={history} />
      {!camera && (
        <BottomButton busy={phase === "sending"} onClick={next}>
          {history.length > 0 ? tx("Scan next ticket") : tx("Scan a ticket")}
        </BottomButton>
      )}
    </>
  );
}
