import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { FIELD_TYPES, MAX_FIELDS, isChoice, newField } from "@/lib/registrationForm";
import { ToggleRow } from "./MoreOptions";

const input =
  "w-full min-h-11 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[15px] outline-none focus:border-[#FF7A00]";
const iconButton =
  "grid h-10 w-10 place-items-center rounded-lg border border-white/10 text-gray-400 hover:text-white disabled:opacity-30";

function Question({ field, index, total, onChange, onMove, onRemove }) {
  const setOption = (i, value) =>
    onChange({ options: field.options.map((o, x) => (x === i ? value : o)) });
  return (
    <div className="space-y-3 rounded-2xl border border-white/10 p-4">
      <label className="block text-xs text-gray-500">
        Question {index + 1}
        <input className={input} value={field.label} maxLength={120} placeholder="e.g. Full name" onChange={(e) => onChange({ label: e.target.value })} />
      </label>
      <label className="block text-xs text-gray-500">
        Answer type
        <select
          className={input}
          value={field.type}
          onChange={(e) => {
            const type = e.target.value;
            onChange({ type, options: isChoice(type) ? (field.options.length ? field.options : ["", ""]) : [] });
          }}
        >
          {FIELD_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>
      {isChoice(field.type) && (
        <div className="space-y-2">
          {field.options.map((option, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={`Option ${i + 1}`} className={input} value={option} maxLength={80} placeholder={`Option ${i + 1}`} onChange={(e) => setOption(i, e.target.value)} />
              <button type="button" aria-label={`Remove option ${i + 1}`} className={iconButton} disabled={field.options.length <= 2} onClick={() => onChange({ options: field.options.filter((_, x) => x !== i) })}>
                <X size={16} />
              </button>
            </div>
          ))}
          <button type="button" className="min-h-10 text-xs font-bold text-[#FF7A00]" onClick={() => onChange({ options: [...field.options, ""] })}>
            Add option
          </button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-[#FF7A00]" checked={field.required} onChange={(e) => onChange({ required: e.target.checked })} />
          Required
        </label>
        <div className="flex gap-2">
          <button type="button" aria-label="Move question up" className={iconButton} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
          <button type="button" aria-label="Move question down" className={iconButton} disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown size={16} /></button>
          <button type="button" aria-label="Delete question" className={iconButton} onClick={onRemove}><Trash2 size={16} /></button>
        </div>
      </div>
    </div>
  );
}

// Off by default: the event then sells tickets exactly as usual.
export default function RegistrationFormCard({ value, onChange }) {
  const form = value || { enabled: false, fields: [] };
  const setFields = (fields) => onChange({ ...form, fields });
  const move = (index, step) => {
    const fields = [...form.fields];
    [fields[index], fields[index + step]] = [fields[index + step], fields[index]];
    setFields(fields);
  };

  return (
    <div className="space-y-4">
      <ToggleRow
        title="Ask guests to fill in a form"
        hint="Off: normal tickets. On: buyers answer once for each ticket."
        checked={form.enabled}
        onChange={(enabled) =>
          onChange({ enabled, fields: enabled && !form.fields.length ? [newField()] : form.fields })
        }
      />
      {form.enabled && (
        <>
          {form.fields.map((field, index) => (
            <Question
              key={field.id}
              field={field}
              index={index}
              total={form.fields.length}
              onChange={(patch) => setFields(form.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)))}
              onMove={(step) => move(index, step)}
              onRemove={() => setFields(form.fields.filter((_, i) => i !== index))}
            />
          ))}
          <button
            type="button"
            disabled={form.fields.length >= MAX_FIELDS}
            onClick={() => setFields([...form.fields, newField()])}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 text-sm font-bold text-gray-300 disabled:opacity-40"
          >
            <Plus size={16} /> Add question
          </button>
        </>
      )}
    </div>
  );
}
