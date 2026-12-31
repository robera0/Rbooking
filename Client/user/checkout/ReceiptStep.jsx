import { Loader2, ShieldCheck, XCircle } from "lucide-react";
import { tx } from "@/i18n";

export default function ReceiptStep({ isCbe, value, error, busy, onChange, onSubmit }) {
  return (
    <section className="space-y-3 rounded-3xl border border-white/[0.08] bg-[#0e0f11] p-5">
      <h2 className="text-base font-bold">{tx("Step 2. Paste your receipt link")}</h2>
      <p id="receipt-help" className="text-[13px] leading-relaxed text-gray-400">
        {isCbe
          ? tx("Open your CBE transfer receipt, copy its link and paste it here.")
          : tx("Telebirr sends you an SMS after you pay. Copy the link in it and paste it here.")}
      </p>
      <input
        name="receipt"
        aria-label={isCbe ? tx("CBE receipt link") : tx("Telebirr receipt link")}
        aria-describedby="receipt-help"
        aria-invalid={Boolean(error)}
        placeholder={isCbe ? tx("Paste your CBE receipt link") : tx("Paste your Telebirr receipt link")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onSubmit()}
        className={`h-12 w-full rounded-2xl border bg-white/[0.03] px-4 text-base outline-none focus:border-[#FF7A00] ${error ? "border-red-500/60" : "border-white/10"}`}
      />
      {error && (
        <p role="alert" className="flex items-start gap-2 text-[13px] font-semibold text-red-400">
          <XCircle size={15} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      <button
        type="button"
        data-track="verify-receipt"
        onClick={onSubmit}
        disabled={busy || !value.trim()}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#FF7A00] text-sm font-black text-black disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />}
        {busy ? tx("Checking your payment") : tx("Verify and get ticket")}
      </button>
    </section>
  );
}
