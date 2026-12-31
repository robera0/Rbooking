import { useState } from "react";
import toast from "react-hot-toast";
import { errorText, useClubAction, useOwnTables } from "../../src/lib/clubApi";

const field = "h-11 w-full rounded-xl border border-white/10 bg-[#121417] px-3 text-sm text-white";
const EMPTY = { name: "", section: "Main floor", kind: "table", capacity: 4, price: "", minSpend: "" };

export default function TableEditor() {
  const tables = useOwnTables();
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const done = (message) => () => { toast.success(message); setForm(EMPTY); setEditing(null); };
  const failed = (error) => toast.error(errorText(error, "Could not save"));
  const save = useClubAction(
    (api, body) => (editing ? api.patch(`/api/club-owner/tables/${editing}`, body) : api.post("/api/club-owner/tables", body)),
    { onSuccess: done("Table saved"), onError: failed },
  );
  const remove = useClubAction((api, id) => api.delete(`/api/club-owner/tables/${id}`), { onSuccess: done("Table removed"), onError: failed });
  const set = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));
  const input = (key, label, props) => (
    <label className="text-xs text-gray-400">
      {label}
      <input className={`${field} mt-1`} value={form[key]} onChange={set(key)} {...props} />
    </label>
  );

  return (
    <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#1C1F22] p-4">
      <h2 className="text-lg font-bold">Tables guests can reserve</h2>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(form); }} className="grid gap-3 sm:grid-cols-3">
        {input("name", "Name", { placeholder: "VIP 1", required: true, maxLength: 60 })}
        {input("section", "Area", { maxLength: 60 })}
        <label className="text-xs text-gray-400">
          Type
          <select className={`${field} mt-1`} value={form.kind} onChange={set("kind")}>
            <option value="table">Table</option>
            <option value="couch">Couch</option>
            <option value="booth">Booth</option>
          </select>
        </label>
        {input("capacity", "Seats", { type: "number", min: 1, max: 100, required: true })}
        {input("price", "Reservation price (ETB, 0 = free)", { type: "number", min: 0, required: true })}
        {input("minSpend", "Minimum spend (optional)", { type: "number", min: 0 })}
        <div className="flex gap-2 sm:col-span-3">
          <button type="submit" disabled={save.isPending} className="h-11 rounded-xl bg-[#FF7A00] px-5 text-sm font-black text-black disabled:opacity-40">
            {editing ? "Save table" : "Add table"}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm(EMPTY); }} className="h-11 rounded-xl border border-white/15 px-4 text-sm">
              Cancel
            </button>
          )}
        </div>
      </form>
      <ul className="divide-y divide-white/[0.06]">
        {tables.data?.length === 0 && <li className="py-3 text-sm text-gray-400">No tables yet. Your club is not listed until you add one.</li>}
        {tables.data?.map((table) => (
          <li key={table._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="text-sm">
              <b>{table.name}</b> <span className="text-gray-400">· {table.section} · {table.capacity} seats · {table.price.toLocaleString()} ETB</span>
            </p>
            <div className="flex gap-2">
              <button type="button" className="min-h-11 rounded-xl border border-white/15 px-3 text-xs font-semibold" onClick={() => { setEditing(table._id); setForm({ ...EMPTY, ...table, minSpend: table.minSpend ?? "" }); }}>
                Edit
              </button>
              <button type="button" className="min-h-11 rounded-xl border border-red-500/30 px-3 text-xs font-semibold text-red-300" onClick={() => window.confirm(`Remove ${table.name}?`) && remove.mutate(table._id)}>
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
