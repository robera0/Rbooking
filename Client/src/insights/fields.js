// How long each form field takes and which one people stop at. Only the field's
// name and whether it is empty are read, never what was typed.
import { fieldName } from "./clean.js";

const emptyField = (el) => {
  if (el.type === "checkbox" || el.type === "radio") return !el.checked;
  if (el.type === "file") return !el.files?.length;
  return !(el.value.length > 0);
};

export function watchFields({ signal, add, page }) {
  let current = null;
  let last = "";
  let submitted = false;

  const finish = (name) => {
    if (!current) return;
    add({ k: "field", page: name, name: current.name, ms: Date.now() - current.at, empty: emptyField(current.el), at: Date.now() });
    current = null;
  };

  const onFocus = ({ target }) => {
    if (!target?.matches?.("input,select,textarea") || target.closest("[data-insights-ui]")) return;
    const name = fieldName(target.name);
    if (!name) return;
    current = { name, el: target, at: Date.now() };
    last = name;
  };
  const options = { signal, capture: true };
  window.addEventListener("focusin", onFocus, options);
  window.addEventListener("focusout", (e) => e.target === current?.el && finish(page()), options);
  window.addEventListener("submit", () => {
    submitted = true;
  }, options);

  return {
    submitted() {
      submitted = true;
    },
    leave(name) {
      finish(name);
      if (name && last && !submitted) add({ k: "fieldLast", page: name, name: last, at: Date.now() });
      last = "";
      submitted = false;
    },
  };
}
