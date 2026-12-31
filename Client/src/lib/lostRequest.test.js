import assert from "node:assert/strict";
import { test } from "node:test";
import { isLost, retryDelay, retryLost, whoIsSignedIn } from "./lostRequest.js";

const lost = { message: "Network Error", code: "ERR_NETWORK" };
const refused = { response: { status: 401 } };

test("only a missing answer counts as lost", () => {
  assert.equal(isLost(lost), true);
  for (const error of [null, undefined, refused, { response: { status: 500 } }, { code: "ERR_CANCELED" }]) assert.equal(isLost(error), false);
});

test("a lost request is asked again a few times, a refusal never", () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => retryLost(n, lost)), [true, true, true, false]);
  assert.equal(retryLost(0, refused), false);
  assert.deepEqual([0, 1, 2, 3].map(retryDelay), [1000, 2000, 4000, 4000]);
});

test("nobody is called signed out because the connection dropped", async () => {
  const never = () => assert.fail("should not ask");
  const user = { email: "a@example.test" };
  assert.deepEqual(await whoIsSignedIn({ user, ask: never }), { user });
  assert.deepEqual(await whoIsSignedIn({ user: null, error: refused, ask: never }), { user: null });
  assert.deepEqual(await whoIsSignedIn({ user: null, error: lost, ask: async () => ({ data: user }) }), { user });
  assert.deepEqual(await whoIsSignedIn({ user: null, error: null, ask: async () => ({ error: refused }) }), { user: null });
  assert.deepEqual(await whoIsSignedIn({ user: null, error: lost, ask: async () => ({ error: lost }) }), { lost: true });
});
