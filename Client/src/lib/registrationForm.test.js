import { test } from "node:test";
import assert from "node:assert/strict";
import { firstGuestProblem, formProblem, newField, responsesToCsv } from "./registrationForm.js";

const fields = [
  { id: "a", type: "short", label: "Name", required: true },
  { id: "b", type: "email", label: "Email", required: false },
];

test("the organizer is told what is unfinished", () => {
  assert.equal(formProblem({ enabled: false, fields: [] }), "");
  assert.match(formProblem({ enabled: true, fields: [] }), /Add a question/);
  assert.match(formProblem({ enabled: true, fields: [newField("short")] }), /write question 1/);
  const choice = { ...newField("single"), label: "Size", options: ["S", " S "] };
  assert.match(formProblem({ enabled: true, fields: [choice] }), /two different options/);
});

test("every ticket needs its required answers", () => {
  assert.equal(firstGuestProblem(fields, [{ a: "Selam" }], 1), null);
  assert.deepEqual(firstGuestProblem(fields, [{ a: "Selam" }], 2), { person: 2, fieldId: "a", message: "This is required" });
  assert.equal(firstGuestProblem(fields, [{ a: "S", b: "nope" }], 1).fieldId, "b");
});

test("the CSV keeps old and new questions and never starts a cell with a formula", () => {
  const csv = responsesToCsv([
    { orderNo: "O1", person: 1, ticket: "R", paid: true, phone: "+251", date: "d", answers: [{ label: "Name", value: '=HYPERLINK("x")' }] },
    { orderNo: "O2", person: 1, ticket: "R", paid: false, phone: "", date: "d", answers: [{ label: "Size", value: ["S", "M"] }] },
  ]);
  const [head, first, second] = csv.split("\r\n");
  assert.match(head, /"Name","Size"$/);
  assert.ok(first.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(first.includes(`"+251"`));
  assert.match(second, /"Not paid".*"","S, M"$/);
});
