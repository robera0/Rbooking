import { Plus, Trash2 } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { Field, inputProps, Problem } from "../ui/Field.jsx";
import { newTicket } from "./eventModel.js";

function TicketRow({ ticket, number, errors, onChange, onRemove }) {
  const id = (field) => `f-${field}-${ticket.key}`;
  const error = (field) => errors[`${field}-${ticket.key}`];
  const input = (field, extra) => (
    <input
      {...inputProps(id(field), error(field))}
      value={ticket[field]}
      onChange={(e) => onChange({ [field]: e.target.value })}
      {...extra}
    />
  );
  return (
    <fieldset className="card">
      <legend className="sr-only">{tx("Ticket {number}", { number })}</legend>
      <div className="row">
        <strong aria-hidden="true">{tx("Ticket {number}", { number })}</strong>
        {ticket.sold > 0 ? (
          <span className="pill">{tx("{count} sold", { count: ticket.sold })}</span>
        ) : (
          <button type="button" className="icon-button" aria-label={tx("Remove")} onClick={onRemove}>
            <Trash2 size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      <Field id={id("name")} label={tx("Ticket name")} error={error("name")}>
        {input("name", { placeholder: tx("e.g. {example}", { example: tx("Regular") }), maxLength: 60 })}
      </Field>
      <label className="toggle">
        {tx("Free")}
        <input type="checkbox" checked={ticket.free} onChange={(e) => onChange({ free: e.target.checked })} />
      </label>
      <div className="pair">
        {!ticket.free && (
          <Field id={id("price")} label={tx("Price in Birr")} error={error("price")}>
            {input("price", { inputMode: "decimal", placeholder: tx("e.g. {example}", { example: "500" }) })}
          </Field>
        )}
        <Field id={id("capacity")} label={tx("How many?")} error={error("capacity")}>
          {input("capacity", { inputMode: "numeric", placeholder: tx("e.g. {example}", { example: "100" }) })}
        </Field>
      </div>
      {ticket.ticketId && (
        <label className="toggle">
          {tx("On sale")}
          <input type="checkbox" checked={ticket.isActive} onChange={(e) => onChange({ isActive: e.target.checked })} />
        </label>
      )}
    </fieldset>
  );
}

export default function TicketRows({ tickets, errors, onChange }) {
  return (
    <section>
      <h2>{tx("Tickets")}</h2>
      {tickets.map((ticket, index) => (
        <TicketRow
          key={ticket.key}
          ticket={ticket}
          number={index + 1}
          errors={errors}
          onChange={(patch) => onChange(tickets.map((t) => (t === ticket ? { ...t, ...patch } : t)))}
          onRemove={() => onChange(tickets.filter((t) => t !== ticket))}
        />
      ))}
      <button type="button" id="f-ticket" className="button secondary" onClick={() => onChange([...tickets, newTicket()])}>
        <Plus size={20} aria-hidden="true" />
        {tx("Add ticket")}
      </button>
      <Problem id="f-ticket" error={errors.ticket} />
    </section>
  );
}
