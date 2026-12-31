import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "viewlog-"));
process.env.LOG_DIR = dir;
const { readLogs } = await import("../service/logViewer.service.js");

const line = (o) => JSON.stringify(o);

describe("reading logs in the console", () => {
  before(() => {
    const request = (i, level = "info") => line({ time: `2026-12-05T10:00:${String(i).padStart(2, "0")}Z`, level, event: "request", requestId: `r${i}`, path: "/api/events" });
    fs.writeFileSync(path.join(dir, "app-2026-12-05.log"), [...Array(60).keys()].map((i) => request(i)).join("\n") + "\nnot json\n");
    fs.writeFileSync(path.join(dir, "error-2026-12-05.log"), [request(1, "warn"), request(2, "error")].join("\n") + "\n");
    fs.writeFileSync(path.join(dir, "app-2026-12-04.log"), request(3) + "\n");
    fs.writeFileSync(path.join(dir, "ticket-verification-failures.log"), line({ time: "2026-12-01T00:00:00Z", reason: "TICKET_EXPIRED", verifier: { userId: "u1", email: "selam@example.com" } }) + "\n");
    fs.writeFileSync(path.join(dir, "mail.log"), '2026-12-05T09:00:00.000Z ACCEPTED_BY_MAIL_SERVER {"email":"selam@example.com"}\n');
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("shows the newest first, a page at a time, and lists the days", async () => {
    const first = await readLogs({ source: "all", date: "2026-12-05" });
    assert.equal(first.total, 61);
    assert.equal(first.pages, 2);
    assert.equal(first.entries.length, 50);
    assert.equal(first.entries[0].text, "not json");
    assert.equal(first.entries[1].requestId, "r59");
    assert.deepEqual(first.dates, ["2026-12-05", "2026-12-04"]);
    const second = await readLogs({ source: "all", date: "2026-12-05", page: 2 });
    assert.equal(second.entries.length, 11);
    assert.equal(second.entries.at(-1).requestId, "r0");
  });

  test("shows only problems by default, from the latest day", async () => {
    const result = await readLogs({});
    assert.equal(result.date, "2026-12-05");
    assert.deepEqual(result.entries.map((e) => e.level), ["error", "warn"]);
  });

  test("searches without caring about capitals", async () => {
    const result = await readLogs({ source: "all", date: "2026-12-05", q: "R42" });
    assert.deepEqual(result.entries.map((e) => e.requestId), ["r42"]);
  });

  test("shows failed payment checks and password emails, with full addresses", async () => {
    const checks = await readLogs({ source: "verification" });
    assert.equal(checks.entries[0].reason, "TICKET_EXPIRED");
    assert.equal(checks.entries[0].verifier.email, "selam@example.com");
    const mail = await readLogs({ source: "mail" });
    assert.match(mail.entries[0].text, /ACCEPTED_BY_MAIL_SERVER.*selam@example\.com/);
  });

  test("cannot be pointed at any other file", async () => {
    await assert.rejects(readLogs({ source: "all", date: "../../.env" }), /date/i);
    await assert.rejects(readLogs({ source: "../app" }), /source/i);
    await assert.rejects(readLogs({ q: ["a"] }), /search/i);
  });

  test("is empty, not an error, when nothing was logged", async () => {
    const result = await readLogs({ source: "all", date: "2020-01-01" });
    assert.deepEqual([result.total, result.pages, result.entries], [0, 1, []]);
  });
});
