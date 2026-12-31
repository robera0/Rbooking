// Where organizers pay for add-ons. Maps to PATCH /settings/addons. The
// packages themselves are managed in the admin console.

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { getAddonSettings, saveAddonSettings } from "../../services/addons.service";

const inputClass =
  "h-11 w-full rounded-xl border border-white/[0.08] bg-[#121417] px-3 text-sm font-medium text-white placeholder:text-gray-600 focus:border-[#FF7A00]/50 focus:outline-none";

const toForm = (a) => ({
  phone: a.payment.telebirrPhone,
  receiver: a.payment.receiverName,
});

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
        payment: { telebirrPhone: form.phone, receiverName: form.receiver },
      });
      setForm(toForm(saved));
      toast.success("Payment details saved");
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
    return <div className="h-48 animate-pulse rounded-[2rem] bg-[#1C1F22]" />;
  }

  return (
    <form
      onSubmit={save}
      className="rounded-[2rem] border border-white/[0.06] bg-[#1C1F22] p-5 sm:p-6"
    >
      <h2 className="font-black uppercase tracking-tighter text-lg text-white">Add-on payments</h2>
      <p className="mt-1 text-xs font-medium text-gray-500">
        Wristband and gate staff packages are set up in the admin console (scanner.paysso.et, Add-ons).
        Organizers can order once these payment details are filled in.
      </p>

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
        Save payment details
      </button>
    </form>
  );
}
