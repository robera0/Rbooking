// The small bar shown only with "Ask before counting".
import { createRoot } from "react-dom/client";
import { tx } from "../i18n/index.js";
import { createTicker, noticeBottom } from "./consentRules.js";
import "./notice-bar.css";

const BARS = "[data-bottom-bar], .tabs, .bottom";

function Line({ text, onYes, onNo }) {
  return (
    <div className="insights-line">
      <p>{text}</p>
      <div>
        <button type="button" className="insights-no" onClick={onNo}>{tx("No thanks")}</button>
        <button type="button" className="insights-ok" onClick={onYes}>{tx("OK")}</button>
      </div>
    </div>
  );
}

function Notice({ onChoice }) {
  return (
    <section className="insights-notice" aria-label={tx("Visit counting")}>
      <Line
        text={tx("We count visits, clicks and searches to make Paysso better. We never save passwords or what you type in forms.")}
        onYes={() => onChoice("ok")}
        onNo={() => onChoice("no")}
      />
    </section>
  );
}

const typing = () => document.activeElement?.matches?.("input:not([type=checkbox]):not([type=radio]), textarea");

// A ticket's code is held up at the door: nothing may lie over it.
const showingTicket = () => [...document.querySelectorAll("img.qr, [data-entry-code]")].some((el) => el.getBoundingClientRect().width > 0);

export function createNotice(onChoice) {
  const holder = document.createElement("div");
  holder.setAttribute("data-insights-ui", "");
  document.body.appendChild(holder);
  const root = createRoot(holder);
  let open = false;
  let padded = "";
  let lastBottom = "";

  // Room under the page, so nothing at its end stays hidden behind the bar.
  const pad = (value) => {
    if (value === padded) return;
    padded = value;
    document.body.style.paddingBottom = value;
  };

  const place = () => {
    const box = holder.firstElementChild;
    if (!open || !box) return pad("");
    const bars = [...document.querySelectorAll(BARS)].map((el) => el.getBoundingClientRect());
    const bottom = noticeBottom(bars, window.innerHeight);
    box.style.setProperty("--insights-bottom", bottom);
    // Shown once its place has held for two looks: a bar drawn later must not
    // move the buttons from under a finger.
    if (bottom === lastBottom) box.dataset.placed = "";
    lastBottom = bottom;
    // Out of the way of the phone keyboard, and of a ticket.
    box.hidden = showingTicket() || (Boolean(typing()) && !box.contains(document.activeElement));
    pad(box.hidden ? "" : `${box.offsetHeight + 16}px`);
  };

  const tick = createTicker(place, 500);
  return {
    show(next) {
      open = next;
      tick(open);
      root.render(open ? <Notice onChoice={onChoice} /> : null);
      requestAnimationFrame(place);
    },
  };
}
