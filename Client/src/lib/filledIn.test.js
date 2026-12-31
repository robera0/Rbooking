import assert from "node:assert/strict";
import { test } from "node:test";
import { filledIn } from "./filledIn.js";

const read = (boxes) => boxes;

test("what the phone filled in is used", () => {
  assert.deepEqual(filledIn({ email: "a@example.test", password: "made-up" }, { email: "", password: "" }, read), { email: "a@example.test", password: "made-up" });
});

test("only the asked fields are taken, and other values stay", () => {
  assert.deepEqual(filledIn({ email: "", other: "x", rememberMe: "on" }, { email: "typed@example.test", rememberMe: true }, read), { email: "typed@example.test", rememberMe: true });
});
