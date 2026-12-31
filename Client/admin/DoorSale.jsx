import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, CheckCircle, Loader2, XCircle } from "lucide-react";
import {
  ORGANIZER_DOOR_SALE,
  useDoorSale,
  useDoorSaleOptions,
} from "./api/doorSale.api";

const READER_ID = "door-receipt-reader";
const money = (n) => `${Number(n || 0).toLocaleString()} Birr`;

// Sell tickets at the gate: the buyer pays the organizer's Telebirr number
// and shows the receipt; scanning its QR (or pasting the link) checks the
// payment and lets them in. No account needed.
export default function DoorSale({ apiBase = ORGANIZER_DOOR_SALE }) {
  const { data: events, isPending, isError } = useDoorSaleOptions(apiBase);
  const sell = useDoorSale(apiBase);
  const [eventId, setEventId] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [pasted, setPasted] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const scannerRef = useRef(null);
  const activeRef = useRef(false);

  const event = (events || []).find((e) => e._id === eventId) || events?.[0];
  const tiers = event?.tiers || [];
  const tier = tiers.find((t) => t._id === ticketId) || (tiers.length === 1 ? tiers[0] : null);

  const stopCamera = async () => {
    if (scannerRef.current && activeRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (error) {
        console.error("Could not stop the camera", error);
      } finally {
        activeRef.current = false;
      }
    }
    setCameraOn(false);
  };

  useEffect(() => () => void stopCamera(), []);

  const submit = async (receipt) => {
    if (!tier) {
      setOutcome({ ok: false, message: "Choose a ticket type first." });
      return;
    }
    setOutcome(null);
    try {
      const result = await sell.mutateAsync({ ticketId: tier._id, receipt });
      setOutcome({ ok: true, sale: result });
      setPasted("");
    } catch (error) {
      setOutcome({
        ok: false,
        message: error?.response?.data?.message || "Could not complete this sale.",
      });
    }
  };

  const startCamera = async () => {
    if (!tier) {
      setOutcome({ ok: false, message: "Choose a ticket type first." });
      return;
    }
    setOutcome(null);
    setCameraOn(true);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const scanner = new Html5Qrcode(READER_ID);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w, h) * 0.7), height: Math.floor(Math.min(w, h) * 0.7) }) },
        async (decoded) => {
          await stopCamera();
          await submit(decoded);
        },
        () => {},
      );
      activeRef.current = true;
    } catch (error) {
      console.error("Camera error", error);
      activeRef.current = false;
      setCameraOn(false);
      setOutcome({ ok: false, message: "Could not open the camera. Check camera permission." });
    }
  };

  const selectClass =
    "w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm outline-none focus:border-[#FF7A00]";

  return (
    <div className="w-full max-w-xl space-y-6">
      <div className="space-y-1 border-b border-white/[0.04] pb-5">
        <h1 className="text-2xl font-bold">Door Sale</h1>
        <p className="text-sm text-gray-500">
          The buyer pays the organizer's Telebirr or CBE account and shows the receipt. Scan its QR to let them in.
        </p>
      </div>

      {isPending && <p className="text-sm text-gray-500">Loading...</p>}
      {isError && <p className="text-sm text-red-300">Could not load events. Reload the page.</p>}
      {!isPending && !isError && (events || []).length === 0 && (
        <p className="rounded-2xl border border-white/10 p-5 text-sm text-gray-400">
          No published events with paid tickets to sell.
        </p>
      )}

      {event && (
        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#16181b] p-5">
          <label className="block space-y-1 text-xs text-gray-500">
            Event
            <select
              className={selectClass}
              value={event._id}
              onChange={(e) => {
                setEventId(e.target.value);
                setTicketId("");
              }}
            >
              {events.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.organizer ? `${e.name} · ${e.organizer}` : e.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs text-gray-500">
            Ticket type
            <select className={selectClass} value={tier?._id || ""} onChange={(e) => setTicketId(e.target.value)}>
              {tiers.length > 1 && <option value="">Choose...</option>}
              {tiers.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name} · {money(t.price)} · {t.available} left
                </option>
              ))}
            </select>
          </label>

          <div id={READER_ID} className={cameraOn ? "overflow-hidden rounded-2xl" : "hidden"} />

          {cameraOn ? (
            <button onClick={stopCamera} className="w-full rounded-xl border border-white/10 py-3 text-sm">
              Stop camera
            </button>
          ) : (
            <button
              onClick={startCamera}
              disabled={sell.isPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF7A00] py-3.5 text-sm font-bold text-black disabled:opacity-50"
            >
              {sell.isPending ? <Loader2 className="animate-spin" size={16} /> : <Camera size={16} />}
              Scan receipt QR
            </button>
          )}

          <div className="flex gap-2">
            <input
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Or paste the receipt link"
              className={selectClass}
            />
            <button
              onClick={() => submit(pasted)}
              disabled={!pasted.trim() || sell.isPending}
              className="rounded-xl border border-white/10 px-4 text-sm disabled:opacity-40"
            >
              Check
            </button>
          </div>
        </div>
      )}

      {outcome?.ok && (
        <div role="status" className="space-y-1 rounded-2xl border border-green-500/40 bg-green-500/10 p-5">
          <p className="flex items-center gap-2 text-lg font-bold text-green-400">
            <CheckCircle size={20} /> Paid and checked in
          </p>
          {outcome.sale.payer && (
            <p className="text-base font-bold">Paid by {outcome.sale.payer}</p>
          )}
          <p className="text-sm">
            {outcome.sale.quantity} × {outcome.sale.ticketName} · {money(outcome.sale.total)}
          </p>
          <p className="text-xs text-gray-400">
            {outcome.sale.eventName} · Receipt {outcome.sale.receiptNo}
            {outcome.sale.paidAt && ` · paid ${new Date(outcome.sale.paidAt).toLocaleString()}`}
          </p>
          {outcome.sale.accountOff && (
            <p className="text-xs text-yellow-400">
              This was paid to an account that is switched off. Take down any sign showing that number.
            </p>
          )}
          {!outcome.sale.timeKnown && (
            <p className="text-xs text-yellow-400">Payment time was not on the receipt, so its age was not checked.</p>
          )}
        </div>
      )}
      {outcome && !outcome.ok && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-300">
          <XCircle size={20} className="mt-0.5 shrink-0" /> {outcome.message}
        </div>
      )}
    </div>
  );
}
