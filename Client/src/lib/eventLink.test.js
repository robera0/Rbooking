import { test } from "node:test";
import assert from "node:assert/strict";
import { eventIdFromParam, eventPath } from "./eventLink.js";

const ID = "6b1c0f851ee44857dc44e0b4";
const event = (name) => ({ _id: ID, name });

test("puts the event name and the organizer in the link", () => {
  assert.equal(
    eventPath(event("Lost in Langano"), "LinkUp Hawassa"),
    `/events/lost-in-langano-by-linkup-hawassa-${ID}`,
  );
});

test("uses just the event name when the organizer isn't known yet", () => {
  assert.equal(eventPath(event("Jebena Groove VOL:01-DIASPORA SZN")), `/events/jebena-groove-vol-01-diaspora-szn-${ID}`);
});

test("falls back to the organizer when the name has no Latin letters", () => {
  assert.equal(eventPath(event("የጀበና ምሽት"), "LinkUp"), `/events/linkup-${ID}`);
});

test("falls back to the plain id when neither can be written in a link", () => {
  assert.equal(eventPath(event("የጀበና ምሽት"), "ሊንክ"), `/events/${ID}`);
  assert.equal(eventPath({ _id: ID }), `/events/${ID}`);
});

test("drops apostrophes, accents and symbols", () => {
  assert.equal(eventPath(event("  Abel's Café & Friends!! ")), `/events/abels-cafe-friends-${ID}`);
});

test("keeps long names short without ending on a dash", () => {
  const path = eventPath(event("very long event name ".repeat(10)));
  assert.ok(path.length < 110, path);
  assert.ok(!path.includes(`--${ID}`), path);
});

test("reads the id back out of a readable link", () => {
  assert.equal(eventIdFromParam(`lost-in-langano-by-linkup-${ID}`), ID);
});

test("old links with only the id still work", () => {
  assert.equal(eventIdFromParam(ID), ID);
});

test("leaves anything else as it is", () => {
  assert.equal(eventIdFromParam("not-an-id"), "not-an-id");
  assert.equal(eventIdFromParam(undefined), undefined);
  assert.equal(eventPath({ _id: "ev7", name: "Test" }), "/events/ev7");
});
