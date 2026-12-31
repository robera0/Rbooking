import { test, describe, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "applog-"));
process.env.LOG_DIR = dir;

const { redact, logEvent, pruneLogs } = await import("../utils/logger.js");
const { requestLog, resumeLogContext } = await import("../middlewares/requestLog.js");
const { captureConsole } = await import("../utils/logSetup.js");

const read = (prefix) => {
  const file = fs.readdirSync(dir).find((f) => f.startsWith(`${prefix}-`));
  if (!file) return [];
  return fs.readFileSync(path.join(dir, file), "utf8").trim().split("\n").map((l) => JSON.parse(l));
};
const clean = () => fs.readdirSync(dir).forEach((f) => fs.rmSync(path.join(dir, f)));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("redact", () => {
  test("never keeps passwords, tokens or keys, however deeply nested", () => {
    const out = JSON.stringify(redact({
      password: "p@ss", confirmPassword: "p@ss", newPassword: "p@ss",
      nested: [{ refreshToken: "abc", token: "abc", apiKey: "abc", authorization: "abc", cookie: "abc", code: "abc", secret: "abc" }],
    }));
    assert.doesNotMatch(out, /p@ss|"abc"/);
  });
  test("keeps emails, masks phones and account numbers, and leaves out form answers", () => {
    const out = redact({ email: "selam@example.com", phone: "0911223344", accountNumber: "1000123457441", attendees: [{ a: 1 }], answers: ["x"] });
    assert.deepEqual(out, { email: "selam@example.com", phone: "***3344", accountNumber: "***7441", attendees: "[1 hidden]", answers: "[1 hidden]" });
  });
  test("an email box holding something else is not written down", () => {
    assert.deepEqual(redact({ email: "myPassw0rd" }), { email: "(not an email)" });
  });
  test("scrubs secrets inside plain text and shortens huge values", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMyJ9.c2lnbmF0dXJl";
    assert.doesNotMatch(redact(`failed ${jwt}`), /eyJ/);
    assert.doesNotMatch(redact("mongodb+srv://admin:hunter2@db/x"), /hunter2/);
    assert.ok(redact("x".repeat(5000)).length < 700);
    assert.equal(redact("data:image/png;base64,AAAA"), "[data url]");
  });
  test("keeps what an error says without the request settings that hold API keys", () => {
    const error = Object.assign(new Error("Request failed"), { config: { headers: { "x-api-key": "k-123" } }, response: { status: 401, data: { message: "bad key" } } });
    const out = redact(error);
    assert.equal(out.message, "Request failed");
    assert.equal(out.response.status, 401);
    assert.ok(out.stack);
    assert.doesNotMatch(JSON.stringify(out), /k-123/);
  });
});

describe("files", () => {
  beforeEach(clean);
  test("writes one JSON line per event and repeats errors in the error file", () => {
    logEvent("info", "something", { orderNo: "ORD-1" });
    logEvent("error", "broke", { why: "because" });
    assert.deepEqual(read("app").map((l) => l.event), ["something", "broke"]);
    assert.deepEqual(read("error").map((l) => l.event), ["broke"]);
  });
  test("deletes files older than 30 days and keeps the rest", () => {
    for (const name of ["app-2026-01-01.log", "error-2026-01-01.log", "app-2026-03-01.log", "mail.log"]) fs.writeFileSync(path.join(dir, name), "");
    pruneLogs(new Date("2026-03-02T00:00:00Z"));
    assert.deepEqual(fs.readdirSync(dir).sort(), ["app-2026-03-01.log", "mail.log"]);
  });
});

describe("requests", () => {
  let server;
  let base;
  beforeEach(async () => {
    clean();
    if (server) return;
    const app = express();
    app.use(requestLog);
    app.use(express.json());
    app.use(resumeLogContext);
    app.use(cookieParser());
    app.get("/api/health", (_req, res) => res.sendStatus(200));
    app.post("/api/thing/:id", (req, res) => {
      req.user = { id: "u1", role: "user" };
      console.error("inside the handler:", new Error("boom"));
      res.status(400).json({ message: "This order expired." });
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    server.unref();
    base = `http://127.0.0.1:${server.address().port}`;
  });

  test("records who asked for what, the answer and why it failed", async () => {
    const restore = captureConsole();
    const res = await fetch(`${base}/api/thing/7?code=SECRET&page=2`, {
      method: "POST", headers: { "content-type": "application/json", cookie: "refreshToken=zzz" },
      body: JSON.stringify({ password: "p@ss", quantity: 2 }),
    });
    restore();
    await new Promise((r) => setTimeout(r, 50));
    const id = res.headers.get("x-request-id");
    const request = read("app").find((l) => l.event === "request");
    assert.equal(request.requestId, id);
    assert.equal(request.status, 400);
    assert.equal(request.level, "warn");
    assert.equal(request.route, "/api/thing/:id");
    assert.deepEqual(request.user, { id: "u1", role: "user" });
    assert.deepEqual(request.session, { access: false, refresh: true });
    assert.equal(request.message, "This order expired.");
    assert.equal(request.body.quantity, 2);
    assert.equal(request.query.page, "2");
    assert.doesNotMatch(JSON.stringify(read("app")), /p@ss|SECRET|zzz/);
    // What the code printed while handling it carries the same id.
    const printed = read("error").find((l) => l.event === "console");
    assert.equal(printed.requestId, id);
    assert.match(JSON.stringify(printed), /boom/);
  });

  test("records a request whose body could not be read", async () => {
    await fetch(`${base}/api/thing/7`, { method: "POST", headers: { "content-type": "application/json" }, body: "{bad" });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(read("app").find((l) => l.event === "request").status, 400);
  });

  test("skips the health check", async () => {
    await fetch(`${base}/api/health`);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(read("app").length, 0);
  });
});
