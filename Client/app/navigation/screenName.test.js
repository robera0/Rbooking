import test from "node:test";
import assert from "node:assert/strict";
import { PAGES } from "../../src/insights/names.js";
import { screenName } from "./screenName.js";

test("every app screen is counted as a page the server knows", () => {
  const routes = ["events", "search", "event", "pay", "tickets", "ticket", "account", "signin", "signup", "delete", "details", "orgEvents", "scan", "eventForm", "postpone", "sales"];
  for (const name of routes) assert.ok(PAGES.includes(screenName({ name })), name);
});
