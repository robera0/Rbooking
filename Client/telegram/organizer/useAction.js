import { useRef, useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { haptic } from "../tg.js";

/** One action at a time, with its failure as a sentence. */
export function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      haptic("error");
      setError(tx(failure.message));
    }
    lock.current = false;
    setBusy(false);
  };
  return { busy, error, run, setError };
}
