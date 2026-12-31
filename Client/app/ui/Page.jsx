// One screen: an optional top bar and the part that scrolls.
import { useLayoutEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";
import { tx } from "../../src/i18n/index.js";
import { useApp } from "../context.js";

// Where each list was left, by name.
const positions = new Map();

export const BackButton = ({ onClick, className = "back" }) => (
  <button type="button" className={className} aria-label={tx("Back")} onClick={onClick}>
    <ChevronLeft size={26} aria-hidden="true" />
  </button>
);

export default function Page({ back = false, title, action, over, memory, className = "", children }) {
  const { nav } = useApp();
  const scroller = useRef(null);
  useLayoutEffect(() => {
    if (memory) scroller.current.scrollTop = positions.get(memory) ?? 0;
  }, [memory]);
  return (
    <>
      {(back || title || action) && (
        <header className="topbar">
          {back ? <BackButton onClick={nav.back} /> : <span />}
          <strong>{title}</strong>
          <span className="topbar-action">{action}</span>
        </header>
      )}
      {over}
      <div
        ref={scroller}
        className={`scroll ${back || title ? "" : "bare"} ${className}`}
        onScroll={memory ? (event) => positions.set(memory, event.currentTarget.scrollTop) : undefined}
      >
        <main>{children}</main>
      </div>
    </>
  );
}
