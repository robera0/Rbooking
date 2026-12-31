import { test } from "node:test";
import assert from "node:assert/strict";
import { connectWithRetry } from "../utils/connectWithRetry.js";

test("keeps trying until the database answers, waiting longer each time", async () => {
  let calls = 0;
  const waits = [];
  await connectWithRetry(
    async () => {
      calls += 1;
      if (calls < 4) throw new Error("down");
    },
    { wait: async (ms) => waits.push(ms), log: () => {} },
  );
  assert.equal(calls, 4);
  assert.deepEqual(waits, [2000, 4000, 8000]);
});

test("the wait stops growing at 30 seconds", async () => {
  let calls = 0;
  const waits = [];
  await connectWithRetry(
    async () => {
      if (++calls < 8) throw new Error("down");
    },
    { wait: async (ms) => waits.push(ms), log: () => {} },
  );
  assert.equal(Math.max(...waits), 30000);
});
