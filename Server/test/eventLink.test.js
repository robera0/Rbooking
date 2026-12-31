import { test } from "node:test";
import assert from "node:assert/strict";
import { eventPath } from "../utils/eventLink.js";

const ID = "6b1c0f851ee44857dc44e0b4";

// Must give the same links as Client/src/lib/eventLink.js.
test("the link names the event and organizer and ends in the id", () => {
  assert.equal(
    eventPath({ _id: ID, name: "Lost in Langano" }, "LinkUp Hawassa"),
    `/events/lost-in-langano-by-linkup-hawassa-${ID}`,
  );
  assert.equal(eventPath({ _id: ID, name: "  Abel's Café & Friends!! " }), `/events/abels-cafe-friends-${ID}`);
});

test("names in other scripts are left out rather than encoded", () => {
  assert.equal(eventPath({ _id: ID, name: "የጀበና ምሽት" }, "LinkUp"), `/events/linkup-${ID}`);
  assert.equal(eventPath({ _id: ID, name: "የጀበና ምሽት" }, "ሊንክ"), `/events/${ID}`);
});

test("long names are cut without a trailing dash", () => {
  const path = eventPath({ _id: ID, name: "very long event name ".repeat(10) });
  assert.ok(path.length <= "/events/".length + 61 + ID.length);
  assert.ok(!path.includes("--"));
});

test("an object id is accepted", () => {
  assert.equal(eventPath({ _id: { toString: () => ID }, name: "Jazz" }), `/events/jazz-${ID}`);
});
