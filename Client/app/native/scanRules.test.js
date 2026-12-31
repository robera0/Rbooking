import assert from "node:assert/strict";
import test from "node:test";
import { closedByPerson } from "./scanRules.js";

test("only a close that a person could have made is taken as one", () => {
  assert.equal(closedByPerson("OS-PLUG-BARC-0006", 3000), true);
  assert.equal(closedByPerson("OS-PLUG-BARC-0006", 40), false);
  assert.equal(closedByPerson("OS-PLUG-BARC-0007", 3000), false);
  assert.equal(closedByPerson(undefined, 3000), false);
});
