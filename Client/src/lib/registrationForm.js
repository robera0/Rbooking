import { tx } from "../i18n/index.js";
// The optional form filled in once per ticket. The server checks the same
// rules again; these give the person quick, plain messages.
export const FIELD_TYPES = [
  { value: "short", label: "Short text" },
  { value: "long", label: "Long text" },
  { value: "phone", label: "Phone" },
  { value: "email", label: "Email" },
  { value: "number", label: "Number" },
  { value: "single", label: "Single choice" },
  { value: "multiple", label: "Multiple choice" },
  { value: "checkbox", label: "Checkbox (agreement)" },
];
export const MAX_FIELDS = 20;
export const EMPTY_FORM_SETTINGS = { enabled: false, fields: [] };

export const isChoice = (type) => type === "single" || type === "multiple";
export const formIsOn = (form) => Boolean(form?.enabled && form.fields?.length);

export const newField = (type = "short", random = Math.random) => ({
  id: `q${random().toString(36).slice(2, 10)}`,
  type,
  label: "",
  required: false,
  options: isChoice(type) ? ["", ""] : [],
});

const filled = (options) => (options || []).map((o) => o.trim()).filter(Boolean);

/** Why the organizer's form cannot be published yet, or "". */
export function formProblem(form) {
  if (!form?.enabled) return "";
  if (!form.fields.length) return "Add a question to the registration form, or switch it off";
  for (const [index, field] of form.fields.entries()) {
    if (!field.label.trim()) return `Registration form: write question ${index + 1}`;
    if (isChoice(field.type) && new Set(filled(field.options)).size < 2) {
      return `Registration form: "${field.label}" needs at least two different options`;
    }
  }
  return "";
}

const isEmpty = (value) =>
  value === undefined || value === false || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);

function answerProblem(field, value) {
  if (isEmpty(value)) return field.required ? tx("This is required") : "";
  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return tx("Enter a valid email");
  if (field.type === "phone" && String(value).replace(/\D/g, "").length < 9) return tx("Enter a valid phone number");
  if (field.type === "number" && !Number.isFinite(Number(value))) return tx("Enter a number");
  return "";
}

/** The first missing or wrong answer: { person, fieldId, message }, or null. */
export function firstGuestProblem(fields, guests, quantity) {
  for (let person = 0; person < quantity; person += 1) {
    for (const field of fields) {
      const message = answerProblem(field, guests[person]?.[field.id]);
      if (message) return { person: person + 1, fieldId: field.id, message };
    }
  }
  return null;
}

export const displayValue = (value) =>
  Array.isArray(value) ? value.join(", ") : value === true ? "Yes" : value === false ? "No" : String(value ?? "");

// A spreadsheet runs a cell that starts with = + - @ as a formula, so those
// are written as plain text.
const cell = (value) => {
  const text = String(value ?? "");
  // A plain number such as +251911223344 is harmless and stays as it is.
  const risky = /^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text);
  const safe = risky ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** One row per person. Questions asked at different times each get a column. */
export function responsesToCsv(responses) {
  const questions = [];
  for (const response of responses) {
    for (const answer of response.answers) {
      if (!questions.includes(answer.label)) questions.push(answer.label);
    }
  }
  const head = ["Order", "Person", "Ticket", "Paid", "Buyer phone", "Date", ...questions];
  const rows = responses.map((r) => {
    const byLabel = new Map(r.answers.map((a) => [a.label, displayValue(a.value)]));
    return [r.orderNo, r.person, r.ticket, r.paid ? "Paid" : "Not paid", r.phone, r.date, ...questions.map((q) => byLabel.get(q) ?? "")];
  });
  return [head, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
