import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, X } from "lucide-react";
import { errorText, useClubAction } from "../../src/lib/clubApi";

// Admits a guest from the code on their phone, by camera or by typing it.
export default function CheckInBox() {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const checkIn = useClubAction((api, value) => api.post("/api/club-owner/check-in", { code: value }));
  const submit = useRef(null);
  submit.current = (value) => value.trim() && checkIn.mutate(value.trim(), { onSuccess: () => setCode("") });

  useEffect(() => {
    if (!scanning) return undefined;
    const reader = new Html5Qrcode("club-reader");
    let read = false;
    const started = reader.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: 220 },
      (text) => {
        if (read) return;
        read = true;
        setScanning(false);
        submit.current(text);
      },
    );
    started.catch(() => setScanning(false));
    return () => {
      started.then(() => reader.stop()).catch(() => {});
    };
  }, [scanning]);

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#1C1F22] p-4">
      <form onSubmit={(e) => { e.preventDefault(); submit.current(code); }} className="flex flex-wrap gap-2">
        <input
          aria-label="Reservation code"
          placeholder="Reservation code (TBL-…)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="h-11 min-w-48 flex-1 rounded-xl border border-white/10 bg-[#121417] px-3 text-sm text-white"
        />
        <button type="submit" disabled={checkIn.isPending || !code.trim()} className="h-11 rounded-xl bg-[#FF7A00] px-5 text-sm font-black text-black disabled:opacity-40">
          Check in
        </button>
        <button type="button" onClick={() => setScanning((on) => !on)} className="flex h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-sm font-semibold">
          {scanning ? <X size={16} /> : <Camera size={16} />} {scanning ? "Close camera" : "Scan"}
        </button>
      </form>
      {scanning && <div id="club-reader" className="mx-auto mt-3 max-w-xs overflow-hidden rounded-xl" />}
      {checkIn.isSuccess && (
        <p role="status" className="mt-3 rounded-xl bg-emerald-500/15 p-3 text-sm font-semibold text-emerald-300">
          Let them in: {checkIn.data.guestName}, {checkIn.data.tableName}, {checkIn.data.partySize} guests
        </p>
      )}
      {checkIn.isError && (
        <p role="alert" className="mt-3 rounded-xl bg-red-500/15 p-3 text-sm font-semibold text-red-300">
          {errorText(checkIn.error, "Could not check this code")}
        </p>
      )}
    </div>
  );
}
