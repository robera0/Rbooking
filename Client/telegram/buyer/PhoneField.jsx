// The buyer's phone number: shared from Telegram, or typed.
import { useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { canRequestContact, requestContact } from "../tg.js";

const TRIES = 8;

// Telegram delivers a shared number to the bot, which takes a moment.
async function sharedPhone() {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const { me } = await api("/api/telegram/me");
    if (me.phone) return me.phone;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return "";
}

export default function PhoneField({ value, error, onChange }) {
  const [waiting, setWaiting] = useState(false);
  const [note, setNote] = useState("");

  const share = async () => {
    setNote("");
    if (!(await requestContact())) return;
    setWaiting(true);
    const phone = await sharedPhone().catch(() => "");
    setWaiting(false);
    if (phone) onChange(phone);
    else setNote(tx("The number did not arrive. Please type it."));
  };

  return (
    <section className="field">
      <label htmlFor="phone">{tx("Your phone")}</label>
      <input
        id="phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        className="input"
        placeholder="0911 234 567"
        value={value}
        aria-invalid={Boolean(error)}
        onChange={(change) => onChange(change.target.value.replace(/[^\d+\s]/g, ""))}
      />
      {(error || note) && (
        <p className="error" role="alert">
          {error || note}
        </p>
      )}
      {canRequestContact() && (
        <button type="button" className="link accent" disabled={waiting} onClick={share}>
          {waiting ? tx("Please wait…") : tx("Share my Telegram number")}
        </button>
      )}
    </section>
  );
}
