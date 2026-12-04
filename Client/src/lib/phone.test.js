import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeEthiopianPhone } from "./phone.js";

test("accepts the usual ways of writing a number", () => {
  for (const input of ["911223344", "0911223344", "+251911223344", "+2510911223344", "0711 223 344"]) {
    assert.match(normalizeEthiopianPhone(input), /^\+251[79]\d{8}$/, input);
  }
});

test("refuses short, long and non-mobile numbers", () => {
  for (const input of ["", "1", "91122334", "9112233445", "0111223344", "+251"]) {
    assert.equal(normalizeEthiopianPhone(input), "", input);
  }
});
