import test from "node:test";
import assert from "node:assert/strict";
import am from "./am/index.js";
import { fill, translate } from "./translate.js";

test("English passes through unchanged", () => {
  assert.equal(translate("en", "Get tickets", am), "Get tickets");
});

test("Amharic is looked up, and unknown text stays in English", () => {
  assert.equal(translate("am", "Search", { Search: "ፈልግ" }), "ፈልግ");
  assert.equal(translate("am", "Something new", {}), "Something new");
});

test("values are filled into the translated sentence", () => {
  assert.equal(translate("am", "{count} left", { "{count} left": "{count} ቀርቷል" }, { count: 4 }), "4 ቀርቷል");
  assert.equal(fill("Show {name}", { name: "Solstice" }), "Show Solstice");
  assert.equal(fill("Keep {unknown}", {}), "Keep {unknown}");
});

test("every translation keeps the same placeholders as the English", () => {
  const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [english, amharic] of Object.entries(am)) {
    assert.equal(holes(amharic), holes(english), english);
  }
});

test("every translation is written in Ethiopic script", () => {
  for (const [english, amharic] of Object.entries(am)) {
    assert.match(amharic, /[ሀ-፿]/, english);
  }
});
