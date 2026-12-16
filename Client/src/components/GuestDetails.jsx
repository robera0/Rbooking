import { displayValue } from "@/lib/registrationForm";
import { tx } from "@/i18n";

const input =
  "w-full min-h-12 rounded-2xl border bg-white/[0.03] px-4 text-base font-medium outline-none focus:border-[#FF7A00]";

function Question({ field, value, error, onChange, id }) {
  const border = error ? "border-red-500/60" : "border-white/10";
  const title = (
    <span className="text-[12px] font-bold text-gray-300">
      {field.label}
      {field.required ? <span className="text-[#FF7A00]"> *</span> : <span className="font-medium text-gray-600"> {tx("(optional)")}</span>}
    </span>
  );
  if (field.type === "checkbox") {
    return (
      <div>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-[#FF7A00]" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {title}
        </label>
        {error && <p role="alert" className="text-[12px] text-red-400">{error}</p>}
      </div>
    );
  }
  if (field.type === "single" || field.type === "multiple") {
    const picked = Array.isArray(value) ? value : [];
    return (
      <fieldset>
        <legend className="mb-1">{title}</legend>
        {field.options.map((option) => (
          <label key={option} className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type={field.type === "single" ? "radio" : "checkbox"}
              name={id}
              className="h-5 w-5 shrink-0 accent-[#FF7A00]"
              checked={field.type === "single" ? value === option : picked.includes(option)}
              onChange={(e) =>
                onChange(field.type === "single" ? option : e.target.checked ? [...picked, option] : picked.filter((o) => o !== option))
              }
            />
            {option}
          </label>
        ))}
        {error && <p role="alert" className="text-[12px] text-red-400">{error}</p>}
      </fieldset>
    );
  }
  const type = { phone: "tel", email: "email", number: "text" }[field.type] || "text";
  const common = { id, value: value ?? "", onChange: (e) => onChange(e.target.value), "aria-invalid": Boolean(error), className: `${input} ${border}` };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block">{title}</label>
      {field.type === "long" ? (
        <textarea {...common} rows={3} maxLength={1000} className={`${input} ${border} py-3`} />
      ) : (
        <input {...common} type={type} inputMode={field.type === "number" ? "decimal" : undefined} maxLength={200} />
      )}
      {error && <p role="alert" className="text-[12px] text-red-400">{error}</p>}
    </div>
  );
}

// One set of questions for each ticket being bought.
export default function GuestDetails({ fields, quantity, guests, onChange, problem }) {
  const set = (person, fieldId, value) =>
    onChange(
      Array.from({ length: Math.max(quantity, guests.length) }, (_, i) =>
        i === person ? { ...guests[i], [fieldId]: value } : { ...guests[i] },
      ),
    );
  return (
    <div className="space-y-6">
      {Array.from({ length: quantity }, (_, person) => (
        <section key={person} className="space-y-4 rounded-2xl border border-white/10 p-4">
          {quantity > 1 && (
            <h3 className="text-sm font-black text-[#FF7A00]">{tx("Person {number} of {total}", { number: person + 1, total: quantity })}</h3>
          )}
          {fields.map((field) => (
            <Question
              key={field.id}
              id={`guest-${person}-${field.id}`}
              field={field}
              value={guests[person]?.[field.id]}
              error={problem?.person === person + 1 && problem.fieldId === field.id ? problem.message : ""}
              onChange={(value) => set(person, field.id, value)}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

export function GuestSummary({ fields, quantity, guests, onEdit }) {
  return (
    <div className="mb-8 rounded-2xl border border-white/10 p-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">{tx("Guest details")}</p>
        <button type="button" onClick={onEdit} className="min-h-10 px-2 text-xs font-bold text-[#FF7A00]">{tx("Edit")}</button>
      </div>
      {Array.from({ length: quantity }, (_, person) => (
        <p key={person} className="truncate text-sm text-gray-300">
          {person + 1}. {fields.map((f) => displayValue(guests[person]?.[f.id])).filter(Boolean).slice(0, 2).join(" · ") || "—"}
        </p>
      ))}
    </div>
  );
}
