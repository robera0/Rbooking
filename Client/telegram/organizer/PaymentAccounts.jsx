// The accounts buyers pay into. Used on its own screen and inside the event
// form, so it never submits the form around it.
import { useState } from "react";
import { Plus } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { haptic } from "../tg.js";
import { focusField } from "../ui/Field.jsx";
import { accountProblem, newAccount } from "./paymentModel.js";
import AccountCard from "./AccountCard.jsx";

let keys = 0;
const keyed = (account) => ({ ...account, key: `a${(keys += 1)}` });

export default function PaymentAccounts({ organizer, onSaved }) {
  const [accounts, setAccounts] = useState(() =>
    (organizer.paymentMethods.length ? organizer.paymentMethods : [newAccount("Telebirr")]).map(keyed),
  );
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({ error: "", saved: false });
  const update = (next) => {
    setAccounts(next);
    setProblems([]);
    setNote({ error: "", saved: false });
  };

  const save = async () => {
    if (busy) return;
    const found = accounts.map(accountProblem);
    setProblems(found);
    const first = found.findIndex(Boolean);
    if (first >= 0) return focusField(`${accounts[first].key}-${found[first].number ? "number" : "name"}`);
    setBusy(true);
    try {
      const paymentMethods = accounts.map(({ key, ...account }) => account);
      const answer = await api("/api/telegram/organizer/payment", { method: "PUT", body: { paymentMethods }, as: "organizer" });
      haptic("success");
      setNote({ error: "", saved: true });
      onSaved(answer.organizer);
    } catch (failure) {
      haptic("error");
      setNote({ error: tx(failure.message), saved: false });
    }
    setBusy(false);
  };

  const providers = organizer.cbeEnabled ? ["Telebirr", "CBE"] : ["Telebirr"];
  return (
    <>
      {accounts.map((account, index) => (
        <AccountCard
          key={account.key}
          id={account.key}
          account={account}
          problem={problems[index]}
          onChange={(patch) => update(accounts.map((a) => (a === account ? { ...a, ...patch } : a)))}
          onRemove={() => update(accounts.filter((a) => a !== account))}
        />
      ))}
      <div className="adders">
        {providers.map((provider) => (
          <button key={provider} type="button" className="link accent" onClick={() => update([...accounts, keyed(newAccount(provider))])}>
            <Plus size={18} aria-hidden="true" />
            {provider === "CBE" ? tx("Add CBE account") : tx("Add Telebirr account")}
          </button>
        ))}
      </div>
      {note.error && (
        <p className="error" role="alert">
          {note.error}
        </p>
      )}
      <button type="button" className="button secondary" disabled={busy} aria-busy={busy} onClick={save}>
        {busy ? tx("Please wait…") : note.saved ? tx("Saved") : tx("Save payment accounts")}
      </button>
    </>
  );
}
