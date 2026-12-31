import test from "node:test";
import assert from "node:assert/strict";
import { appPath } from "./apiPaths.js";

test("Telegram routes of the shared screens become app routes", () => {
  assert.equal(appPath("/api/telegram/organizer"), "/api/app/organizer");
  assert.equal(appPath("/api/telegram/organizer/payment"), "/api/app/organizer/payment");
  assert.equal(appPath("/api/telegram/events/abc/share"), "/api/app/organizer/events/abc/share");
  assert.equal(appPath("/api/telegram/me"), "/api/app/me");
});

test("website routes are left alone", () => {
  assert.equal(appPath("/api/events/1"), "/api/events/1");
  assert.equal(appPath("/api/auth/tickets_home"), "/api/auth/tickets_home");
});

test("a Telegram route with no app route is a mistake, not a request", () => {
  assert.throws(() => appPath("/api/telegram/connect"), /No app route/);
});
