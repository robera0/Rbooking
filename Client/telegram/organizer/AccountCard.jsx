import { useState } from "react";
import { Trash2 } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { Field, inputProps } from "../ui/Field.jsx";

export default function AccountCard({ id, account, problem, onChange, onRemove }) {
  const [asking, setAsking] = useState(false);
  const cbe = account.provider === "CBE";
  const error = (key) => problem?.[key] && tx(problem[key]);
  return (
    <div className="card">
      <div className="row">
        <strong>{cbe ? "CBE" : "Telebirr"}</strong>
        <button type="button" className="link muted" onClick={asking ? onRemove : () => setAsking(true)}>
          {asking ? tx("Tap again to remove") : <Trash2 size={20} aria-label={tx("Remove")} />}
        </button>
      </div>
      <Field id={`${id}-number`} label={cbe ? tx("Account number") : tx("Telebirr number")} error={error("number")}>
        <input
          {...inputProps(`${id}-number`, problem?.number)}
          inputMode="numeric"
          placeholder={tx("e.g. {example}", { example: cbe ? "1000123456789" : "0911234567" })}
          value={account.accountNumber}
          onChange={(e) => onChange({ accountNumber: e.target.value })}
        />
      </Field>
      <Field id={`${id}-name`} label={cbe ? tx("Name on the account") : tx("First name on the account")} error={error("name")}>
        <input
          {...inputProps(`${id}-name`, problem?.name)}
          maxLength={60}
          placeholder={tx("e.g. {example}", { example: cbe ? "Abebe Kebede" : "Abebe" })}
          value={account.receiverName}
          onChange={(e) => onChange({ receiverName: e.target.value })}
        />
      </Field>
      <label className="toggle">
        {tx("Buyers can pay into it")}
        <input type="checkbox" checked={account.isActive} onChange={(e) => onChange({ isActive: e.target.checked })} />
      </label>
    </div>
  );
}
