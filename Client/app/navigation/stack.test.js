import test from "node:test";
import assert from "node:assert/strict";
import { entry, pop, push, replaceTop, resetTo, transitionOf } from "./stack.js";

const names = (stack) => stack.map((item) => item.route.name);
const start = [entry({ name: "events" }, 1)];

test("a screen goes on top and back takes it off", () => {
  const open = push(start, { name: "event" }, 2);
  assert.deepEqual(names(open), ["events", "event"]);
  assert.deepEqual(names(pop(open)), ["events"]);
  assert.deepEqual(names(start), ["events"]);
});

test("back at the root stays there", () => {
  assert.equal(pop(start), start);
});

test("a tab starts over", () => {
  const open = push(start, { name: "event" }, 2);
  assert.deepEqual(names(push(open, { name: "tickets" }, 3)), ["tickets"]);
});

test("replacing keeps the screens behind", () => {
  const open = push(start, { name: "event" }, 2);
  assert.deepEqual(names(replaceTop(open, { name: "pay" }, 3)), ["events", "pay"]);
});

test("only a screen uncovered after a change is drawn again", () => {
  const open = push(start, { name: "signin" }, 2, 4);
  assert.equal(pop(open, 4)[0].version, 0);
  assert.equal(pop(open, 5)[0].version, 1);
});

test("the direction of the move", () => {
  const open = push(start, { name: "event" }, 2);
  assert.equal(transitionOf(start, open), "push");
  assert.equal(transitionOf(open, pop(open)), "pop");
  assert.equal(transitionOf(open, replaceTop(open, { name: "pay" }, 3)), "");
  assert.equal(transitionOf(open, resetTo([{ name: "orgEvents" }, { name: "sales" }], 9)), "");
  assert.equal(transitionOf(start, push(start, { name: "tickets" }, 5)), "");
});
