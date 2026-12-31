import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import am from "../src/i18n/am/index.js";

const APP = path.dirname(fileURLToPath(import.meta.url));
const files = readdirSync(APP, { recursive: true }).filter((file) => /\.jsx?$/.test(file) && !file.includes(".test."));
const texts = files.flatMap((file) =>
  [...readFileSync(path.join(APP, file), "utf8").matchAll(/\btx\(\s*(?:[\w>= !?.]+\?\s*)?"((?:[^"\\]|\\.)*)"(?:\s*:\s*"((?:[^"\\]|\\.)*)")?/g)]
    .flatMap((match) => [match[1], match[2]])
    .filter(Boolean),
);

test("every text of the app has an Amharic one", () => {
  assert.ok(texts.length > 60);
  assert.deepEqual([...new Set(texts.filter((text) => !am[text]))], []);
});
