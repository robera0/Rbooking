import { tx } from "../../src/i18n/index.js";

/** The one main action of a screen, pinned to the bottom. `beside`: a lesser one. */
export const BottomButton = ({ children, beside, busy, disabled, onClick, track }) => (
  <div className="bottom">
    <div>
      {beside}
      <button type="button" className="button" data-track={track} disabled={disabled || busy} aria-busy={busy} onClick={onClick}>
        {busy ? tx("Please wait…") : children}
      </button>
    </div>
  </div>
);
