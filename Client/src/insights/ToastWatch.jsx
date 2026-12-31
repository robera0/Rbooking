// Error messages shown on screen are problems worth counting.
import { useEffect } from "react";
import { useToasterStore } from "react-hot-toast";
import { noteIssue } from "./track.js";

const seen = new Set();

export default function ToastWatch() {
  const { toasts } = useToasterStore();
  useEffect(() => {
    toasts
      .filter((t) => t.type === "error" && typeof t.message === "string" && !seen.has(`${t.id}:${t.message}`))
      .forEach((t) => {
        seen.add(`${t.id}:${t.message}`);
        noteIssue({ kind: "message", text: t.message });
      });
  }, [toasts]);
  return null;
}
