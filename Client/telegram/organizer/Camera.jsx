// The camera reader the website uses, for where Telegram has no QR popup
// (desktop and web). Loaded only when a scan is started there.
import { useEffect, useRef, useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { MESSAGES_IN_CHAT } from "../tg.js";

export default function Camera({ onCode, onClose }) {
  const [problem, setProblem] = useState("");
  const latest = useRef(onCode);
  latest.current = onCode;

  useEffect(() => {
    let reader;
    let closed = false;
    const start = async () => {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (closed) return;
      reader = new Html5Qrcode("reader");
      await reader.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 230, height: 230 } }, (code) =>
        latest.current(code),
      );
      // Closed while the camera was still starting.
      if (closed) await reader.stop();
    };
    const started = start().catch(() => {
      setProblem(
        MESSAGES_IN_CHAT
          ? tx("The camera could not be opened. Allow camera access, or scan with a phone.")
          : tx("The camera could not be opened. Allow camera access in your phone’s settings."),
      );
    });
    return () => {
      closed = true;
      started.then(() => (reader?.isScanning ? reader.stop() : undefined)).catch(() => {});
    };
  }, []);

  return (
    <>
      <div id="reader" className="camera" />
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <button type="button" className="button secondary" onClick={onClose}>
        {tx("Close camera")}
      </button>
    </>
  );
}
