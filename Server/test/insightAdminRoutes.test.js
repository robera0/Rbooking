import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { startTestMongo } = await import("./helpers/testMongo.js");
const { default: SuperAdminRouter } = await import("../routes/superAdmin.routes.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");
const { default: redisClient } = await import("../config/redis.js");
const { AuditLog } = await import("../models/auditLog.model.js");

let mongo;
let server;
let base;

before(async () => {
  mongo = await startTestMongo();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth/super_admin", SuperAdminRouter);
  app.use(errorHandler);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/api/auth/super_admin/insights`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await redisClient.quit().catch(() => {});
  await mongo.stop();
});

const call = (path, role = "super_admin", method = "GET", body) => {
  const token = role && jwt.sign({ id: String(new mongoose.Types.ObjectId()), role }, process.env.ACCESS_TOKEN_SECRET);
  return fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token && { cookie: `accessToken=${token}` }) },
    ...(body && { body: JSON.stringify(body) }),
  });
};
const PATHS = ["summary", "funnel", "sources", "pages", "page?path=%2F", "events", "searches", "audience",
  "issues", "visits", "findings", "export?table=daily", "settings"];

test("only a super admin may look or change", async () => {
  for (const path of PATHS) {
    assert.equal((await call(`/${path}`, null)).status, 401, path);
    for (const role of ["user", "admin", "club_owner"]) assert.equal((await call(`/${path}`, role)).status, 403, path);
  }
  assert.equal((await call("/settings", "admin", "PATCH", { on: false })).status, 403);
  assert.equal((await call("/issues/abc", "user", "PATCH", { state: "fixed" })).status, 403);
});

test("every report answers on an empty database", async () => {
  for (const path of PATHS) assert.equal((await call(`/${path}`)).status, 200, path);
  assert.match((await call("/export?table=daily")).headers.get("content-type"), /text\/csv/);
  assert.equal((await call("/summary?from=bad")).status, 400);
  assert.equal((await call("/visits/unknown")).status, 404);
});

test("settings are saved and written to the audit log", async () => {
  const res = await call("/settings", "super_admin", "PATCH", { ask: true });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.ask, true);
  assert.equal((await (await call("/settings")).json()).data.ask, true);
  assert.equal(await AuditLog.countDocuments({ action: "insights.settings" }), 1);
  assert.equal((await call("/settings", "super_admin", "PATCH", { recordings: { host: "http://x" } })).status, 400);
});
