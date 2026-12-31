// Collects the fixed words of our own screens (buttons, headings, labels), so a
// screen recording can show those and hide everything else: see
// src/insights/hidePrivate.js. New screens are picked up by themselves.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FOLDERS = ["admin", "user", "club", "telegram", "app", "src"];
// Made-up people live here, and tests. A real buyer may have the same name.
const SKIP = /(^|\/)(superadmin|dataset|insights|assets|i18n)(\/|$)|\.test\.|devPlugin|Privacy_Setting|\/Review\.jsx$/;
// Examples for a box to fill in, such as "Abel Tesfaye".
const EXAMPLE = /^(placeholder|example)$/;
const CODE = /^(?=.*\d)[A-Z\d-]+$|@/;
const ID = "virtual:interface-words";
const LONGEST = 200;

const filesIn = (folder) =>
  readdirSync(path.join(ROOT, folder), { recursive: true })
    .map((name) => path.join(folder, String(name)))
    .filter((name) => /\.jsx?$/.test(name) && !SKIP.test(name));

// The way React joins the lines of text written between tags.
const joined = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean).join(" ");

function collect(node, add) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((one) => collect(one, add));
  if (node.type === "ImportDeclaration") return;
  if (node.type === "JSXAttribute" && /^(className|style|d|placeholder)$/.test(node.name?.name)) return;
  if (node.type === "ObjectProperty" && EXAMPLE.test(node.key?.name)) return;
  if (node.type === "JSXText") add(joined(node.value));
  // Other text in the code is mostly not for reading, unless it starts like a sentence.
  if (node.type === "StringLiteral" && /^\p{Lu}/u.test(node.value)) add(joined(node.value));
  Object.entries(node).forEach(([key, value]) => {
    if (key !== "loc" && key !== "extra" && key !== "errors") collect(value, add);
  });
}

export function wordsOf(code) {
  const found = new Set();
  const add = (text) => {
    if (/\p{L}/u.test(text) && text.length <= LONGEST && !CODE.test(text)) found.add(text);
  };
  collect(parse(code, { sourceType: "module", plugins: ["jsx"] }).program, add);
  return [...found];
}

export const interfaceWords = () =>
  [...new Set(FOLDERS.flatMap(filesIn).flatMap((name) => wordsOf(readFileSync(path.join(ROOT, name), "utf8"))))].sort();

export default function interfaceWordsPlugin() {
  return {
    name: "interface-words",
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    load: (id) => (id === `\0${ID}` ? `export default ${JSON.stringify(interfaceWords())};` : null),
  };
}
