import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";

process.env.ACCESS_TOKEN_SECRET ||= "test-access-secret";
process.env.REFRESH_TOKEN_SECRET ||= "test-refresh-secret";

const { default: router } = await import("../routes/superAdmin.routes.js");
const { generateAccessToken } = await import("../service/token.js");
const { default: redisClient } = await import("../config/redis.js");

test("only a super admin can read the logs", async () => {
  const app = express();
  app.use(cookieParser());
  app.use(router);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const get = (role) =>
    fetch(`http://127.0.0.1:${server.address().port}/logs`, {
      headers: role ? { cookie: `accessToken=${generateAccessToken({ id: "u1", role })}` } : {},
    });
  try {
    assert.equal((await get()).status, 401);
    assert.equal((await get("user")).status, 403);
    assert.equal((await get("admin")).status, 403);
    const ok = await get("super_admin");
    assert.equal(ok.status, 200);
    assert.ok(Array.isArray((await ok.json()).entries));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    redisClient.disconnect();
  }
});
