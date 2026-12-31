// Where an organizer made in Telegram stands with Paysso's approval.
import { tx } from "../../src/i18n/index.js";
import { MESSAGES_IN_CHAT } from "../tg.js";

// `labelled`: a label beside it already says it is waiting.
export default function Approval({ approval, paid = false, labelled = false }) {
  if (approval?.state === "waiting") {
    return (
      <p className="notice">
        {!labelled && <strong>{tx("Waiting for approval")}</strong>}
        {MESSAGES_IN_CHAT
          ? tx("Your event is saved as a draft. Paysso will check your account and send you a message here.")
          : tx("Your event is saved as a draft. Paysso will check your account.")}
      </p>
    );
  }
  if (approval?.state === "refused") {
    return (
      <p className="notice">
        <strong>{tx("Paysso did not approve your account")}</strong>
        <span>{approval.reason}</span>
        <span className="muted">{tx("Fix this, then publish again.")}</span>
      </p>
    );
  }
  if (approval?.state === "none" && paid) {
    return <p className="notice">{tx("Your first paid event needs Paysso’s approval. Publishing sends it to be checked.")}</p>;
  }
  return null;
}
