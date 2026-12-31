// Very long text once held up the whole server while it was being logged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { redact } from "../utils/logger.js";

const timed = (work) => {
  const from = performance.now();
  const result = work();
  return { result, ms: performance.now() - from };
};

test("very long text is logged at once", () => {
  for (const text of ["a".repeat(900_000), "a+".repeat(450_000), "a ".repeat(450_000), "hash=".repeat(180_000)]) {
    const { result, ms } = timed(() => redact({ padding: text }));
    assert.ok(ms < 200, `took ${Math.round(ms)} ms`);
    assert.ok(result.padding.length <= 601);
  }
});

test("many long fields are logged quickly too", () => {
  const body = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`field${i}`, "a".repeat(900)]));
  const { result, ms } = timed(() => redact(body));
  assert.ok(ms < 1000, `took ${Math.round(ms)} ms`);
  assert.ok(Object.keys(result).length <= 61);
});

test("cutting long text never leaves part of an email or token behind", () => {
  const token = `eyJ${"x".repeat(80)}.${"y".repeat(80)}.${"z".repeat(80)}`;
  for (let pad = 700; pad <= 1010; pad += 1) {
    const { note } = redact({ note: `${token} `.repeat(3) + `${"b ".repeat(pad / 2)}visitor.name@example.com ${token} ${"c ".repeat(900)}` });
    assert.doesNotMatch(note, /visitor\.name|eyJ|xxx|yyy|zzz/);
  }
  assert.doesNotMatch(redact({ note: token.replaceAll("x", "x".repeat(40)) }).note, /xxx/);
});

test("ordinary text is unchanged", () => {
  assert.equal(redact({ note: "Paid 450 Birr" }).note, "Paid 450 Birr");
});
