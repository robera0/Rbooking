import { cloneElement, isValidElement, useId } from "react";

// A label and its control, joined so tapping the label focuses the control and
// screen readers announce the name. Works when the child is one element that
// passes `id` on to its input.
export default function LinkedField({ label, children, className = "", labelClassName = "" }) {
  const generated = useId();
  const single = isValidElement(children);
  const id = single ? (children.props.id ?? generated) : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      {single ? cloneElement(children, { id }) : children}
    </div>
  );
}
