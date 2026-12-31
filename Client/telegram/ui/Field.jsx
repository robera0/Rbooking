// A labelled input with its problem beside it.
export const inputProps = (id, error) => ({
  id,
  className: "input",
  "aria-invalid": Boolean(error),
  "aria-describedby": error ? `${id}-error` : undefined,
});

export const Problem = ({ id, error }) =>
  error ? (
    <p className="error" id={`${id}-error`} role="alert">
      {error}
    </p>
  ) : null;

export function Field({ id, label, error, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      <Problem id={id} error={error} />
    </div>
  );
}

const TYPED = "input:not([type=date]):not([type=time]):not([type=file]), textarea";

/**
 * Brings what needs attention into view, label and message included. Phones do
 * not scroll to a field just because it is focused, so that is done here too.
 */
export const focusField = (id) =>
  requestAnimationFrame(() => {
    const field = document.getElementById(id);
    if (!field) return;
    // Dates would open the phone's picker over the message.
    if (field.matches(TYPED)) field.focus({ preventScroll: true });
    const area = field.closest(".field") ?? field;
    const tall = area.offsetHeight > window.innerHeight / 2;
    area.scrollIntoView({ block: tall ? "start" : "center", behavior: "smooth" });
  });
