// The optional form an organizer attaches to an event. It is filled in once
// per ticket. Events without one behave exactly as before.
export const FIELD_TYPES = [
  "short",
  "long",
  "phone",
  "email",
  "number",
  "single",
  "multiple",
  "checkbox",
];
export const MAX_FIELDS = 20;
const MAX_OPTIONS = 20;
const LIMITS = { short: 200, long: 1000, phone: 30, email: 120, number: 30 };
const ID = /^[A-Za-z0-9_-]{1,40}$/;

const text = (value, max) => String(value ?? "").trim().slice(0, max);
export const isChoice = (type) => type === "single" || type === "multiple";

/**
 * A safe copy of what the organizer sent. Questions without wording, and
 * choice questions with fewer than two options, are left out.
 */
export function normalizeForm(input) {
  const seen = new Set();
  const fields = (Array.isArray(input?.fields) ? input.fields : [])
    .slice(0, MAX_FIELDS)
    .map((field, index) => {
      const type = FIELD_TYPES.includes(field?.type) ? field.type : "short";
      let id = ID.test(field?.id ?? "") ? field.id : `q${index + 1}`;
      while (seen.has(id)) id = `${id}_`.slice(-40);
      seen.add(id);
      const options = isChoice(type)
        ? [...new Set((field?.options ?? []).map((o) => text(o, 80)).filter(Boolean))].slice(0, MAX_OPTIONS)
        : [];
      return {
        id,
        type,
        label: text(field?.label, 120),
        required: field?.required === true || field?.required === "true",
        options,
      };
    })
    .filter((f) => f.label && (!isChoice(f.type) || f.options.length >= 2));
  const enabled = input?.enabled === true || input?.enabled === "true";
  return { enabled: enabled && fields.length > 0, fields };
}

export const formIsOn = (form) => Boolean(form?.enabled && form.fields?.length);

function readValue(field, raw) {
  if (field.type === "checkbox") return raw === true || raw === "true";
  if (field.type === "multiple") {
    const picked = Array.isArray(raw) ? raw : [];
    return field.options.filter((o) => picked.includes(o));
  }
  if (field.type === "single") return field.options.includes(raw) ? raw : "";
  return text(raw, LIMITS[field.type] ?? 200);
}

const isEmpty = (value) =>
  value === false || value === "" || (Array.isArray(value) && value.length === 0);

function problemWith(field, value) {
  if (isEmpty(value)) {
    return field.required ? `"${field.label}" is required` : "";
  }
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return `"${field.label}" needs a valid email`;
  }
  if (field.type === "phone" && value.replace(/\D/g, "").length < 9) {
    return `"${field.label}" needs a valid phone number`;
  }
  if (field.type === "number" && !Number.isFinite(Number(value))) {
    return `"${field.label}" must be a number`;
  }
  return "";
}

/**
 * Checks one set of answers per ticket. Returns { attendees } to store (with
 * the question wording copied, so later edits to the form do not change old
 * answers), or { error, person, fieldId }.
 */
export function readAnswers(form, input, quantity) {
  const people = Array.isArray(input) ? input : [];
  if (people.length !== quantity) {
    return { error: `Fill in the details for all ${quantity} guests`, person: people.length + 1 };
  }
  const attendees = [];
  for (const [index, person] of people.entries()) {
    const answers = [];
    for (const field of form.fields) {
      const value = readValue(field, person?.[field.id]);
      const problem = problemWith(field, value);
      if (problem) {
        return {
          error: quantity > 1 ? `Person ${index + 1}: ${problem}` : problem,
          person: index + 1,
          fieldId: field.id,
        };
      }
      answers.push({ fieldId: field.id, label: field.label, type: field.type, value });
    }
    attendees.push({ answers });
  }
  return { attendees };
}
