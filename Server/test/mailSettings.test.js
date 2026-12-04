import { test } from "node:test";
import assert from "node:assert/strict";
import { mailTransportOptions } from "../utils/mailSettings.js";

const login = { EMAIL_USER: "no-reply@example.com", EMAIL_PASS: "x" };

test("without SMTP_HOST it keeps using Gmail", () => {
  assert.equal(mailTransportOptions(login).service, "gmail");
});

test("a cPanel mailbox uses port 465 with SSL by default", () => {
  const options = mailTransportOptions({ ...login, SMTP_HOST: " mail.example.com " });
  assert.deepEqual([options.host, options.port, options.secure, options.service], ["mail.example.com", 465, true, undefined]);
});

test("port 587 must upgrade to TLS", () => {
  const options = mailTransportOptions({ ...login, SMTP_HOST: "mail.example.com", SMTP_PORT: "587" });
  assert.deepEqual([options.secure, options.requireTLS], [false, true]);
});
