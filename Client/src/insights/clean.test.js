import test from "node:test";
import assert from "node:assert/strict";
import { cleanDetails, cleanLabel, cleanStack, cleanTerm, cleanWhere, fieldName, scrubText } from "./clean.js";

test("a label with anything personal is dropped", () => {
  assert.equal(cleanLabel("  Get   tickets "), "Get tickets");
  assert.equal(cleanLabel("mail abel@example.com"), "");
  assert.equal(cleanLabel("Call 0911 234 567"), "");
  assert.equal(cleanLabel("Order 48213"), "");
  assert.equal(cleanLabel("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"), "");
  assert.equal(cleanLabel("a|b$c"), "a b c");
  assert.equal(cleanLabel("x".repeat(10) + " word ".repeat(20)).length <= 40, true);
});

test("search words are lower-cased and short ones ignored", () => {
  assert.equal(cleanTerm("  Jazz Night "), "jazz night");
  assert.equal(cleanTerm("j"), "");
  assert.equal(cleanTerm("abel@x.com"), "");
});

test("error text keeps its words but loses private parts and queries", () => {
  const text = scrubText("Failed for abel@example.com at https://x.et/p?token=abc 0911234567");
  assert.ok(!/abel|token=|0911/.test(text), text);
  assert.ok(text.startsWith("Failed for"));
});

test("an API address keeps no query and no ids", () => {
  assert.equal(cleanWhere("https://api.x.et/api/events/6b1c0f851ee44857dc44e0b4?q=abel"), "/api/events/:id");
});

test("field names only", () => {
  assert.equal(fieldName("email"), "email");
  assert.equal(fieldName("guest-0-field_1234567"), "");
  assert.equal(fieldName("two words"), "");
});

test("only the allowed step details are kept", () => {
  const out = cleanDetails({ how: "copy", eventId: "6b1c0f851ee44857dc44e0b4", password: "x", term: "" });
  assert.deepEqual(out, { how: "copy", eventId: "6b1c0f851ee44857dc44e0b4" });
  assert.deepEqual(cleanDetails({ term: "JAZZ", results: 3 }), { term: "jazz", results: 3 });
});

test("Ethiopic digits, odd separators and %40 count as personal", () => {
  for (const secret of ["፩፪፫፬፭፮", "0911/22/33/44", "0911,22,33,44", "0911.22.33.44", "0911 22-33 44", "abel%40example.com"]) {
    assert.equal(cleanLabel(`call ${secret}`), "", secret);
    const text = scrubText(`call ${secret} now`);
    assert.ok(!text.includes(secret) && !text.includes("example.com"), `${secret} -> ${text}`);
  }
  assert.equal(cleanLabel("1,500 birr"), "1,500 birr");
});

test("what a JSON error quotes is dropped, and stacks are cleaned here too", () => {
  const message = `Unexpected token 'A', "Abel Kebede" is not valid JSON`;
  assert.ok(!scrubText(message).includes("Abel"));
  const stack = cleanStack(`SyntaxError: ${message}\n mail abel@x.com 0911223344\n at f (https://paysso.et/assets/index-BxT9a2Kd.js?v=1:1:234567)`);
  assert.ok(!/Abel|abel@|0911|\?v=/.test(stack), stack);
  assert.ok(stack.includes("index-BxT9a2Kd.js:1:234567"), stack);
});
