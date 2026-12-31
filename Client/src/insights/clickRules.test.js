import test from "node:test";
import assert from "node:assert/strict";
import { addClick, cellOf, isSeen, labelFor, looksPressable, movedAlone } from "./clickRules.js";

test("a click lands in one of 40 columns and 20 px rows", () => {
  assert.deepEqual(cellOf(0, 0, 400), { x: 0, y: 0 });
  assert.deepEqual(cellOf(399, 45, 400), { x: 39, y: 2 });
  assert.deepEqual(cellOf(500, 99999, 400), { x: 39, y: 599 });
});

test("three quick clicks close together are rage, once", () => {
  const run = (clicks) => clicks.reduce((state, c) => {
    const next = addClick(state.recent, c);
    return { recent: next.recent, rages: state.rages + (next.rage ? 1 : 0) };
  }, { recent: [], rages: 0 }).rages;
  assert.equal(run([{ x: 10, y: 10, at: 0 }, { x: 12, y: 12, at: 300 }, { x: 15, y: 9, at: 600 }, { x: 15, y: 9, at: 700 }]), 1);
  assert.equal(run([{ x: 10, y: 10, at: 0 }, { x: 80, y: 10, at: 300 }, { x: 10, y: 10, at: 600 }]), 0);
  assert.equal(run([{ x: 10, y: 10, at: 0 }, { x: 10, y: 10, at: 900 }, { x: 10, y: 10, at: 1800 }]), 0);
});

test("the label is data-track, then aria-label, then the text of a button or link", () => {
  const base = { tag: "button", track: "", aria: "", text: "Reserve", inPrivate: false, privatePage: false, inNav: false };
  assert.equal(labelFor({ ...base, track: "reserve" }), "reserve");
  assert.equal(labelFor({ ...base, aria: "Save event" }), "Save event");
  assert.equal(labelFor(base), "Reserve");
  assert.equal(labelFor({ ...base, tag: "div" }), "");
  assert.equal(labelFor({ ...base, inPrivate: true, track: "reserve" }), "");
});

test("on private pages only marked names and menu words are read", () => {
  const base = { tag: "button", track: "", aria: "Remove Abel", text: "Abel Kebede", privatePage: true, inNav: false, inPrivate: false };
  assert.equal(labelFor(base), "");
  assert.equal(labelFor({ ...base, track: "save" }), "save");
  assert.equal(labelFor({ ...base, tag: "a", aria: "", text: "Orders", inNav: true }), "Orders");
});

test("what looks pressable, and what acts outside the page", () => {
  assert.ok(looksPressable({ tag: "button" }));
  assert.ok(looksPressable({ tag: "img" }));
  assert.ok(looksPressable({ tag: "div", pointer: true }));
  assert.ok(!looksPressable({ tag: "div" }));
  assert.ok(!looksPressable({ tag: "input" }));
  assert.ok(!looksPressable({ tag: "a", outside: true }));
});

test("a section is seen when half of it, or half the screen, shows it", () => {
  assert.ok(isSeen({ top: 700, bottom: 900 }, 800));
  assert.ok(!isSeen({ top: 750, bottom: 950 }, 800));
  assert.ok(isSeen({ top: -1000, bottom: 2000 }, 800));
});

test("what an earlier quick press changed does not hide what this press changes", () => {
  assert.equal(movedAlone({ at: 1010 }, [1000], 1300), false);
  assert.equal(movedAlone({ at: 1010 }, [], 1300), true);
  assert.equal(movedAlone({ at: 1290 }, [800], 1300), true);
  assert.equal(movedAlone({ at: 1310 }, [], 1300), false);
  assert.equal(movedAlone({ at: 1299 }, [1300], 1300), true);
});
