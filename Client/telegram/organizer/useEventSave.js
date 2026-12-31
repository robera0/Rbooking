// Checking and saving the form. Two quick taps make one event, and a failure
// leaves everything typed where it is.
import { useRef, useState } from "react";
import { tx } from "../../src/i18n/index.js";
import { api } from "../api.js";
import { haptic } from "../tg.js";
import { forgetLoad } from "../useLoad.js";
import { focusField } from "../ui/Field.jsx";
import { formProblems } from "./eventRules.js";
import { saveEvent } from "./saveEvent.js";

export function useEventSave({ form, event, payable, onSaved }) {
  const stored = useRef(event ? { event, sentPhoto: null } : null);
  const lock = useRef(false);
  const [busy, setBusy] = useState("");
  // The fields last complained about. A message goes once its field is fixed.
  const [shown, setShown] = useState(null);
  const [failure, setFailure] = useState("");
  const live = Boolean(event) && event.status !== "draft";
  const legacyNoEnd = Boolean(event && !event.dates?.end?.dateTime && !event.dates?.end?.localDate);
  const problemsFor = (mode) => formProblems(form, { mode, payable, legacyNoEnd });
  const errors = shown
    ? Object.fromEntries(
        problemsFor(shown.mode)
          .filter((p) => shown.fields.includes(p.field))
          .map((p) => [p.field, tx(p.message, p.values)]),
      )
    : {};

  const save = async (kind) => {
    if (lock.current) return;
    const mode = live ? "live" : kind;
    const problems = problemsFor(mode);
    setShown({ mode, fields: problems.map((p) => p.field) });
    setFailure("");
    if (problems.length) {
      haptic("error");
      return focusField(`f-${problems[0].field}`);
    }
    lock.current = true;
    setBusy(kind);
    try {
      const result = await saveEvent({
        request: api,
        form,
        stored: stored.current,
        publish: mode === "publish",
        onStored: (next) => {
          stored.current = next;
          forgetLoad("org-events");
        },
      });
      haptic("success");
      onSaved(result.event);
    } catch (error) {
      haptic("error");
      setFailure(tx(error.message));
      focusField("f-failure");
      lock.current = false;
      setBusy("");
    }
  };
  return { save, busy, errors, failure, live };
}
