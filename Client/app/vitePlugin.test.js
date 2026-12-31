import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isPhonePlugin, swapFor } from "./vitePlugin.js";

const APP = path.dirname(fileURLToPath(import.meta.url));
const screen = path.join(APP, "../telegram/organizer/Scan.jsx");
const read = (file) => readFileSync(path.join(APP, file), "utf8");
const exported = (file) =>
  [...read(file).matchAll(/^export (?:async )?(?:const|function|class) (\w+)/gm)].map((match) => match[1]);

test("shared screens get the app's tg.js and api.js", () => {
  assert.equal(swapFor("../tg.js", screen), path.join(APP, "platform.js"));
  assert.equal(swapFor("../api.js", screen), path.join(APP, "api.js"));
});

test("other imports are untouched", () => {
  assert.equal(swapFor("./Camera.jsx", screen), null);
  assert.equal(swapFor("../lib/events.js", screen), null);
  assert.equal(swapFor("react", screen), null);
  assert.equal(swapFor("./api.js", path.join(APP, "main.jsx")), null);
});

test("only the phone plugins come from Mobile", () => {
  assert.ok(isPhonePlugin("@capacitor/core"));
  assert.ok(isPhonePlugin("@aparajita/capacitor-secure-storage"));
  assert.ok(!isPhonePlugin("@fontsource-variable/onest"));
});

for (const [app, telegram] of [["platform.js", "../telegram/tg.js"], ["api.js", "../telegram/api.js"]]) {
  test(`${app} has everything ${telegram} exports`, () => {
    const mine = new Set(exported(app));
    assert.deepEqual(exported(telegram).filter((name) => !mine.has(name)), []);
  });
}
