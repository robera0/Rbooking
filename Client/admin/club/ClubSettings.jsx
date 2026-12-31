import { useState } from "react";
import toast from "react-hot-toast";
import { errorText, useClubAction } from "../../src/lib/clubApi";

const field = "h-11 w-full rounded-xl border border-white/10 bg-[#121417] px-3 text-sm text-white";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const toForm = (club) => ({
  name: club.name ?? "",
  vibe: club.vibe ?? "",
  description: club.description ?? "",
  dressCode: club.dressCode ?? "",
  city: club.address?.city ?? "",
  streetAddress: club.address?.streetAddress ?? "",
  holdMinutes: club.holdMinutes ?? 15,
  acceptsReservations: club.acceptsReservations !== false,
  paymentMethods: (club.paymentMethods ?? []).map(({ provider, accountNumber, receiverName }) => ({ provider, accountNumber, receiverName })),
  openingHours: DAYS.map((_, day) => {
    const found = club.openingHours?.find((h) => h.day === day);
    return { day, isOpen: found?.isOpen !== false, opensAt: found?.opensAt ?? "", closesAt: found?.closesAt ?? "" };
  }),
});

export default function ClubSettings({ club }) {
  const [form, setForm] = useState(() => toForm(club));
  const [cover, setCover] = useState(null);
  const save = useClubAction(
    async (api) => {
      // The fields first, so choosing a photo never drops them.
      const saved = await api.patch("/api/club-owner/club", form);
      if (!cover) return saved;
      const body = new FormData();
      body.append("coverPage", cover);
      return api.patch("/api/club-owner/club", body);
    },
    {
      onSuccess: () => { toast.success("Saved"); setCover(null); },
      onError: (error) => toast.error(errorText(error, "Could not save")),
    },
  );
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setRow = (key, index, patch) => set(key, form[key].map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const input = (key, label, props) => (
    <label className="text-xs text-gray-400">
      {label}
      <input className={`${field} mt-1`} value={form[key]} onChange={(e) => set(key, e.target.value)} {...props} />
    </label>
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-5 rounded-2xl border border-white/[0.08] bg-[#1C1F22] p-4">
      <h2 className="text-lg font-bold">Club page and payments</h2>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={form.acceptsReservations} onChange={(e) => set("acceptsReservations", e.target.checked)} />
        Accept reservations
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {input("name", "Club name", { required: true })}
        {input("vibe", "Short line", { placeholder: "Live jazz · Rooftop" })}
        {input("city", "City")}
        {input("streetAddress", "Street address")}
        {input("dressCode", "Dress code")}
        {input("holdMinutes", "Minutes a table is held for payment", { type: "number", min: 5, max: 180 })}
        <label className="text-xs text-gray-400 sm:col-span-2">
          About the club
          <textarea rows={3} maxLength={600} value={form.description} onChange={(e) => set("description", e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-[#121417] p-3 text-sm text-white" />
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">Accounts guests pay into</legend>
        {form.paymentMethods.map((method, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[8rem_1fr_1fr_auto]">
            <select aria-label="Bank" className={field} value={method.provider} onChange={(e) => setRow("paymentMethods", i, { provider: e.target.value })}>
              <option>Telebirr</option>
              <option>CBE</option>
            </select>
            <input aria-label="Account number" inputMode="numeric" placeholder="Number" className={field} value={method.accountNumber} onChange={(e) => setRow("paymentMethods", i, { accountNumber: e.target.value })} />
            <input aria-label="Holder name" placeholder="Holder name" className={field} value={method.receiverName} onChange={(e) => setRow("paymentMethods", i, { receiverName: e.target.value })} />
            <button type="button" className="min-h-11 text-xs text-red-300" onClick={() => set("paymentMethods", form.paymentMethods.filter((_, n) => n !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="min-h-11 text-sm font-semibold text-[#FF9D3D]" onClick={() => set("paymentMethods", [...form.paymentMethods, { provider: "Telebirr", accountNumber: "", receiverName: "" }])}>
          Add an account
        </button>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-bold">Opening nights</legend>
        {form.openingHours.map((row, i) => (
          <div key={row.day} className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex w-32 items-center gap-2">
              <input type="checkbox" checked={row.isOpen} onChange={(e) => setRow("openingHours", i, { isOpen: e.target.checked })} />
              {DAYS[row.day]}
            </label>
            {row.isOpen && (
              <>
                <input type="time" aria-label={`${DAYS[row.day]} opens`} className={`${field} !w-32 [color-scheme:dark]`} value={row.opensAt} onChange={(e) => setRow("openingHours", i, { opensAt: e.target.value })} />
                <input type="time" aria-label={`${DAYS[row.day]} closes`} className={`${field} !w-32 [color-scheme:dark]`} value={row.closesAt} onChange={(e) => setRow("openingHours", i, { closesAt: e.target.value })} />
              </>
            )}
          </div>
        ))}
      </fieldset>

      <label className="block text-xs text-gray-400">
        Cover photo (JPG, PNG or WebP, up to 5 MB)
        <input type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block text-sm" onChange={(e) => setCover(e.target.files?.[0] ?? null)} />
      </label>
      <button type="submit" disabled={save.isPending} className="h-11 rounded-xl bg-[#FF7A00] px-6 text-sm font-black text-black disabled:opacity-40">
        Save changes
      </button>
    </form>
  );
}
