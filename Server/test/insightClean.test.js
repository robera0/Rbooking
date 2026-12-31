import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanText, cleanStack, cleanWhere, isBot, safeLabel, safeTag, hostOf } from "../utils/insightClean.js";
import { templatePath } from "../utils/insightNames.js";

test("private data never survives cleaning", () => {
  const secrets = [
    "abel@example.com", "0911223344", "+251 911 22 33 44", "CKD4X8PQ2M", "ORD-9F3K2L1A",
    "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEifQ.sflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
    "dummy_payment_token_1234567890abcdef", "1000123456789",
  ];
  for (const secret of secrets) {
    const out = cleanText(`value ${secret} here`, 300);
    assert.ok(!out.includes(secret), `${secret} -> ${out}`);
    assert.match(out, /^value /);
  }
  assert.equal(cleanText("see https://x.et/r?id=CKD4&k=1 now", 100), "see https://x.et/r now");
  assert.equal(cleanText("Buy 2 tickets", 40), "Buy 2 tickets");
  assert.equal(cleanText("የቲኬት ግዢ", 40), "የቲኬት ግዢ");
  assert.equal(cleanText("a".repeat(10) + " b", 5), "aaaaa");
  assert.equal(cleanText({ evil: 1 }, 40), "");
});

test("stack keeps file positions but loses query strings and numbers", () => {
  const out = cleanStack("Error for 0911223344\n at f (https://paysso.et/assets/index-BxT9a2Kd.js?v=1:1:234567)");
  assert.ok(!out.includes("0911223344"));
  assert.ok(out.includes("index-BxT9a2Kd.js"));
  assert.ok(!out.includes("?v="));
});

test("request paths lose ids and queries", () => {
  assert.equal(cleanWhere("/api/auth/ticket/64b0c0c0c0c0c0c0c0c0c0c0/verify?phone=0911223344"), "/api/auth/ticket/:id/verify");
});

test("labels cannot break counter keys", () => {
  assert.equal(safeLabel("$where|x"), "where x");
  assert.equal(safeLabel("  "), "");
  assert.equal(safeLabel("go ".repeat(40)).length <= 40, true);
});

test("campaign tags keep normal codes and refuse personal ones", () => {
  assert.equal(safeTag("summer2025-promo"), "summer2025-promo");
  assert.equal(safeTag("0911223344"), "");
  assert.equal(safeTag("a@b.com"), "");
  assert.equal(safeTag("$ne"), "");
  assert.equal(hostOf("https://l.instagram.com/x?u=abel"), "l.instagram.com");
});

test("bots are spotted by their user agent", () => {
  assert.ok(isBot(""));
  assert.ok(isBot("Googlebot/2.1"));
  assert.ok(isBot("facebookexternalhit/1.1"));
  assert.ok(isBot("Mozilla/5.0 HeadlessChrome/120"));
  assert.ok(!isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1"));
});

test("pages are templates from a fixed list", () => {
  assert.equal(templatePath("/events/:eventId"), "/events/:eventId");
  assert.equal(templatePath("/events/big-show-64b0c0c0c0c0c0c0c0c0c0c0?ref=a"), "/events/:eventId");
  assert.equal(templatePath("/club/rsvp/ticket"), "/club/rsvp/ticket");
  assert.equal(templatePath("tg:/event"), "tg:/event");
  assert.equal(templatePath("/"), "/");
  for (const bad of ["/superadmin/users", "__proto__", "tg:/nope", "/a.b$c", 5, undefined]) {
    assert.equal(templatePath(bad), "/other");
  }
});
