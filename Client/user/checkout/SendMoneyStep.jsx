import { Copy, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import BankTabs from "@/components/BankTabs";
import { formatBirr, methodsFor, receiverLabel } from "@/lib/checkout";
import { tx } from "@/i18n";

const copy = async (value, what) => {
  try {
    await navigator.clipboard.writeText(String(value));
    toast.success(tx("{label} copied", { label: what }), { id: "copied" });
  } catch {
    toast.error(tx("Couldn't copy. Press and hold the number to copy it."), { id: "copied" });
  }
};

function CopyRow({ label, value, sub, copyValue, what }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[12px] text-gray-400">{label}</p>
        <p className="select-all break-all text-xl font-black text-white">{value}</p>
        {sub && <p className="text-[13px] font-semibold text-gray-300">{sub}</p>}
      </div>
      <button
        type="button"
        data-step="pay_copy"
        data-track="copy-payment"
        aria-label={tx("Copy {label}", { label: what.toLowerCase() })}
        onClick={() => copy(copyValue, what)}
        className="flex h-11 shrink-0 items-center gap-2 rounded-xl border border-white/15 px-3 text-[13px] font-semibold transition hover:bg-white/10"
      >
        <Copy size={15} />
        {tx("Copy")}
      </button>
    </div>
  );
}

export default function SendMoneyStep({ amount, methods, banks, bank, onBankChange, loading, failed, onRetry }) {
  const shown = methodsFor(methods, bank);
  return (
    <section className="space-y-3 rounded-3xl border border-white/[0.08] bg-[#0e0f11] p-5">
      <h2 className="text-base font-bold">{tx("Step 1. Send the money")}</h2>
      {banks.length > 1 && <BankTabs banks={banks} value={bank} onChange={onBankChange} />}
      <div className="divide-y divide-white/[0.08] rounded-2xl border border-[#FF7A00]/40 bg-[#FF7A00]/[0.06] px-4">
        {amount != null && (
          <CopyRow label={tx("Amount")} value={formatBirr(amount)} copyValue={amount} what={tx("Amount")} />
        )}
        {shown.map((method) => (
          <CopyRow
            key={method.accountNumber}
            label={bank === "CBE" ? tx("CBE account") : tx("Telebirr number")}
            value={method.accountNumber}
            sub={receiverLabel(method)}
            copyValue={method.accountNumber}
            what={bank === "CBE" ? tx("Bank account") : tx("Number")}
          />
        ))}
        {shown.length === 0 && (
          <div className="py-4 text-sm text-gray-400">
            {loading ? (
              <span className="flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" /> {tx("Loading the account")}
              </span>
            ) : failed ? (
              <button type="button" onClick={onRetry} className="min-h-11 font-semibold text-[#FF9D3D]">
                {tx("Couldn’t load the account. Try again")}
              </button>
            ) : (
              tx("The organizer hasn't set up a payment account yet. Please contact them.")
            )}
          </div>
        )}
      </div>
    </section>
  );
}
