import test from "node:test";
import assert from "node:assert/strict";
import { connect, showScreen, switchOff, switchOn, track } from "./track.js";

test("events wait, at most 50, until the tracker connects", () => {
  for (let i = 0; i < 60; i += 1) track("share", { how: String(i) });
  let got = [];
  connect((event) => { got = [...got, event]; });
  assert.equal(got.length, 50);
  assert.equal(got[0].details.how, "10");
  track("contact");
  assert.equal(got.at(-1).name, "contact");
});

test("a failing tracker never reaches the app, and off means nothing is kept", () => {
  connect(() => { throw new Error("broken"); });
  assert.doesNotThrow(() => track("contact"));
  switchOff();
  track("contact");
  showScreen("/");
  switchOn();
  let got = [];
  connect((event) => { got = [...got, event]; });
  assert.deepEqual(got.map((e) => e.type), ["screen"]);
});
