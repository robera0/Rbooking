// Signing in with a password when the account was made with Google.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestReplicaSet } from "./helpers/testReplicaSet.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-access-secret";
process.env.REFRESH_TOKEN_SECRET ||= "test-refresh-secret";

const { login } = await import("../controllers/auth.controller.js");
const { default: redisClient } = await import("../config/redis.js");
const { UserModel } = await import("../models/user.model.js");
const { hashPasswords } = await import("../service/password.js");

let mongo;
before(async () => {
  mongo = await startTestReplicaSet();
  await UserModel.create([
    { email: "google@example.test", googleId: "g-1", role: "user" },
    { email: "plain@example.test", password: await hashPasswords("Made-up-1"), role: "user" },
  ]);
});
after(async () => {
  redisClient.disconnect();
  await mongo.stop();
});

const signIn = (body) =>
  new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      cookie() {
        return this;
      },
      json({ message }) {
        resolve({ status: this.statusCode, message });
        return this;
      },
    };
    login({ body, cookies: {} }, res, (error) => resolve({ status: error.statusCode ?? 500, message: error.message }));
  });

test("a Google account is pointed to the Google button", async () => {
  const answer = await signIn({ email: "google@example.test", password: "anything" });
  assert.equal(answer.status, 400);
  assert.match(answer.message, /Continue with Google/);
});

test("a missing or odd email or password is refused, not a server error", async () => {
  for (const body of [{ email: "plain@example.test" }, { password: "x" }, { email: { $ne: null }, password: "x" }, { email: "plain@example.test", password: 5 }]) {
    assert.equal((await signIn(body)).status, 400);
  }
});

test("a password account still signs in, and a wrong password is still refused", async () => {
  assert.equal((await signIn({ email: "plain@example.test", password: "Made-up-1" })).status, 200);
  assert.equal((await signIn({ email: "plain@example.test", password: "wrong" })).status, 401);
});
