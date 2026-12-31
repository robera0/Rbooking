import { useEffect } from "react";
import { tx } from "../../src/i18n/index.js";
import { askConfirm, setClosingConfirmation } from "../tg.js";

const warn = (event) => {
  event.preventDefault();
  event.returnValue = "";
};

/** While there are unsaved changes, leaving or closing asks first. */
export function useLeaveGuard(setGuard, unsaved) {
  useEffect(() => {
    if (!unsaved) return;
    setGuard(() => askConfirm(tx("Leave without saving your changes?")));
    setClosingConfirmation(true);
    window.addEventListener("beforeunload", warn);
    return () => {
      setGuard(null);
      setClosingConfirmation(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [setGuard, unsaved]);
}
