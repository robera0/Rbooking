import { test, before, after, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-access-secret";
process.env.REFRESH_TOKEN_SECRET ||= "test-refresh-secret";
// The router loads the Google sign-in setup, which wants these to exist.
process.env.GOOGLE_CLIENT_ID ||= "test-client-id";
process.env.GOOGLE_CLIENT_SECRET ||= "test-client-secret";

const { default: authRouter } = await import("../routes/auth.routes.js");
const { UserModel } = await import("../models/user.model.js");
const { hashPasswords } = await import("../service/password.js");
const { generateAccessToken, generateRefreshToken } = await import("../service/token.js");
const { default: redisClient } = await import("../config/redis.js");

describe("switching between organizer and user on one browser", () => {
  let mongo;
  let server;
  let base;

  before(async () => {
    mongo = await startTestMongo();
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use("/api/auth", authRouter);
    app.use((err, _req, res, _next) => res.status(err.statusCode || 500).json({ message: err.message }));
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}/api/auth`;
  });
  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    redisClient.disconnect();
    await mongo.stop();
  });
  beforeEach(async () => {
    await UserModel.deleteMany({});
    await UserModel.create({ email: "org@example.com", password: await hashPasswords("pass1234"), role: "admin", status: "active" });
    await UserModel.create({ email: "user@example.com", password: await hashPasswords("pass1234"), role: "user", status: "active" });
  });

  // A tiny cookie jar: remembers Set-Cookie values, drops cleared ones.
  const browser = () => {
    const jar = new Map();
    const absorb = (res) => {
      for (const line of res.headers.getSetCookie()) {
        const [pair] = line.split(";");
        const [name, ...rest] = pair.split("=");
        const value = rest.join("=");
        if (!value || /expires=Thu, 01 Jan 1970/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
    };
    const call = async (method, path, body) => {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
        },
        body: body ? JSON.stringify(body) : method === "GET" ? undefined : "{}",
      });
      absorb(res);
      return res;
    };
    return { jar, call, set: (k, v) => jar.set(k, v) };
  };
  const login = (b, email) => b.call("POST", "/login", { email, password: "pass1234" });
  const whoAmI = async (b) => (await (await b.call("GET", "/user")).json()).user?.role;

  test("after organizer logs out and a user logs in, the browser stays the user", async () => {
    const b = browser();
    assert.equal((await login(b, "org@example.com")).status, 200);
    assert.equal(await whoAmI(b), "admin");
    assert.equal((await b.call("POST", "/logout")).status, 200);
    assert.equal(b.jar.size, 0);
    assert.equal((await login(b, "user@example.com")).status, 200);
    assert.equal(await whoAmI(b), "user");
    // Even after the access token goes away, a refresh must not bring the organizer back.
    b.jar.delete("accessToken");
    const refreshed = await b.call("POST", "/tokens");
    assert.equal(refreshed.status, 200);
    assert.equal(await whoAmI(b), "user");
  });

  test("logging out works even when the access token is expired or missing", async () => {
    const b = browser();
    await login(b, "org@example.com");
    b.set("accessToken", "not-a-valid-token");
    assert.equal((await b.call("POST", "/logout")).status, 200);
    assert.equal(b.jar.has("refreshToken"), false);
    const org = await UserModel.findOne({ email: "org@example.com" });
    assert.equal(org.refreshTokens.length, 0);
    assert.equal((await browser().call("POST", "/logout")).status, 200);
  });

  test("signing in as someone else revokes the previous refresh token", async () => {
    const b = browser();
    await login(b, "org@example.com");
    const oldRefresh = b.jar.get("refreshToken");
    await login(b, "user@example.com");
    const org = await UserModel.findOne({ email: "org@example.com" });
    assert.equal(org.refreshTokens.some((t) => t.token === oldRefresh), false);
    const stale = browser();
    stale.set("refreshToken", oldRefresh);
    assert.equal((await stale.call("POST", "/tokens")).status, 403);
  });

  test("a leftover organizer refresh cookie never overrides a signed-in user", async () => {
    const org = await UserModel.findOne({ email: "org@example.com" });
    const user = await UserModel.findOne({ email: "user@example.com" });
    const orgRefresh = generateRefreshToken({ id: org._id, email: org.email, role: org.role });
    org.refreshTokens.push({ token: orgRefresh });
    await org.save();

    const b = browser();
    b.set("refreshToken", orgRefresh);
    b.set("accessToken", generateAccessToken({ id: user._id, email: user.email, role: user.role }));
    const res = await b.call("POST", "/tokens");
    assert.equal(res.status, 401);
    assert.equal(b.jar.size, 0);
    const after = await UserModel.findOne({ email: "org@example.com" });
    assert.equal(after.refreshTokens.some((t) => t.token === orgRefresh), false);
  });

  test("a normal refresh with a matching session still works", async () => {
    const b = browser();
    await login(b, "user@example.com");
    const res = await b.call("POST", "/tokens");
    assert.equal(res.status, 200);
    assert.equal(await whoAmI(b), "user");
  });

  test("signing in keeps the person signed in for 90 days", async () => {
    const day = 24 * 60 * 60;
    const res = await login(browser(), "user@example.com");
    const cookies = Object.fromEntries(
      res.headers.getSetCookie().map((line) => [line.split("=")[0], line]),
    );
    const maxAge = (name) => Number(cookies[name].match(/Max-Age=(\d+)/i)[1]);
    const lifetime = (name) => {
      const token = cookies[name].split(";")[0].split("=")[1];
      const { iat, exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
      return exp - iat;
    };
    assert.equal(maxAge("refreshToken"), 90 * day);
    assert.equal(lifetime("refreshToken"), 90 * day);
    // The access token stays short, so a suspended account is shut out soon.
    assert.equal(maxAge("accessToken"), 3 * day);
    assert.equal(lifetime("accessToken"), 3 * day);
  });

  test("signing in on a sixth device does not sign out the first", async () => {
    const devices = [];
    for (let i = 0; i < 6; i += 1) {
      const device = browser();
      await login(device, "user@example.com");
      devices.push(device);
      // Tokens issued within the same second are identical; space them out.
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
    devices[0].jar.delete("accessToken");
    assert.equal((await devices[0].call("POST", "/tokens")).status, 200);
  });
});
