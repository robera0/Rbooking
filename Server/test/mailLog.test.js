import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mailLog, mailSettingsSummary, maskEmail } from "../utils/mailLog.js";

test("addresses are masked and the password is never written", () => {
  assert.equal(maskEmail("Selam@Example.com"), "se***@example.com");
  const summary = mailSettingsSummary({ SMTP_HOST: "mail.example.com", EMAIL_USER: "no-reply@example.com", EMAIL_PASS: "s3cret" });
  assert.equal(summary.password, "set");
  assert.ok(!JSON.stringify(summary).includes("s3cret"));
  assert.equal(mailSettingsSummary({}).password, "MISSING");
});

test("each event is added as one line, and a bad path never throws", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "maillog-"));
  const file = path.join(dir, "logs", "mail.log");
  mailLog("A", { n: 1 }, file);
  mailLog("B", {}, file);
  assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, 2);
  assert.doesNotThrow(() => mailLog("C", {}, path.join(file, "not-a-folder", "x.log")));
  fs.rmSync(dir, { recursive: true, force: true });
});
