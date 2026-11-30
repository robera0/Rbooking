// Settings card for event add-ons: on/off + price per extra, and the Telebirr
// account organizers pay to. Maps to PATCH /settings/addons.

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { getAddonSettings, saveAddonSettings } from "../../services/addons.service";

const inputClass =
  "h-11 w-full rounded-xl border border-white/[0.08] bg-[#121417] px-3 text-sm font-medium text-white placeholder:text-gray-600 focus:border-[#FF7A00]/50 focus:outline-none";

const toForm = (a) => ({
  wristbandEnabled: a.wristband.enabled,
  wristbandPrice: String(a.wristband.pricePerUnit),
  staffEnabled: a.gateStaff.enabled,
  staffPrice: String(a.gateStaff.pricePerPerson),
  phone: a.payment.telebirrPhone,
  receiver: a.payment.receiverName,
});

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF7A00]/60 ${
        checked ? "bg-[#FF7A00]" : "bg-white/15"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
          checked ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}

function ExtraRow({ title, unit, enabled, onToggle, price, onPrice }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-black uppercase tracking-tight text-white">{title}</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">
            {unit}
          </p>
        </div>
        <Switch checked={enabled} onChange={onToggle} label={`${title} enabled`} />
      </div>
      <label className="mt-3 block text-[10px] font-bold uppercase tracking-[0.16em] text-gray-500">
        Price (Birr)
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={price}
          onChange={(e) => onPrice(e.target.value)}
          className={`${inputClass} mt-1.5`}
        />
      </label>
    </div>
  );
}

export default function AddonSettingsCard() {
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getAddonSettings()
      .then((a) => active && setForm(toForm(a)))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, []);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await saveAddonSettings({
        wristband: { enabled: form.wristbandEnabled, pricePerUnit: form.wristbandPrice },
        gateStaff: { enabled: form.staffEnabled, pricePerPerson: form.staffPrice },
        payment: { telebirrPhone: form.phone, receiverName: form.receiver },
      });
      setForm(toForm(saved));
      toast.success("Add-on settings saved");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (error) {
    return <p className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>;
  }
  if (!form) {
    return <div className="h-64 animate-pulse rounded-[2rem] bg-[#1C1F22]" />;
  }

  return (
    <form
      onSubmit={save}
      className="rounded-[2rem] border border-white/[0.06] bg-[#1C1F22] p-5 sm:p-6"
    >
      <h2 className="font-black uppercase tracking-tighter text-lg text-white">Add-on settings</h2>
      <p className="mt-1 text-xs font-medium text-gray-500">
        Organizers see only the extras you switch on, and only once payment details are filled in.
      </p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <ExtraRow
          title="Wristbands"
          unit="Price per wristband"
          enabled={form.wristbandEnabled}
          onToggle={set("wristbandEnabled")}
          price={form.wristbandPrice}
          onPrice={set("wristbandPrice")}
        />
        <ExtraRow
          title="Gate staff"
          unit="Price per person per event"
          enabled={form.staffEnabled}
          onToggle={set("staffEnabled")}
          price={form.staffPrice}
          onPrice={set("staffPrice")}
        />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-gray-500">
          Telebirr phone
          <input
            type="tel"
            value={form.phone}
            onChange={(e) => set("phone")(e.target.value)}
            placeholder="09xxxxxxxx"
            className={`${inputClass} mt-1.5`}
          />
        </label>
        <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-gray-500">
          Receiver name
          <input
            type="text"
            value={form.receiver}
            onChange={(e) => set("receiver")(e.target.value)}
            placeholder="Name on the Telebirr account"
            className={`${inputClass} mt-1.5`}
          />
          <span className="mt-1.5 block text-[10px] normal-case tracking-normal text-gray-500">
            Exactly as it appears on Telebirr receipts. Payments are matched on this name, not the phone.
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-[#FF7A00] px-6 text-[11px] font-black uppercase tracking-widest text-white transition-colors hover:bg-white hover:text-[#FF7A00] disabled:opacity-60"
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Save settings
      </button>
    </form>
  );
}
