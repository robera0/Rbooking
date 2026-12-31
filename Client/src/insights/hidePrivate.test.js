import test from "node:test";
import assert from "node:assert/strict";
import { cleanUrl, createHider } from "./hidePrivate.js";
import { interfaceWords, wordsOf } from "../../vite.interfaceWords.js";

const ORIGIN = "https://paysso.et";
const ID = "0123456789abcdef01234567";
const hider = (strict, words = ["Your tickets", "Search orders"]) => createHider({ words, strict: () => strict, origin: ORIGIN });
const inside = (marked) => ({ tagName: "P", closest: () => (marked ? {} : null) });

test("a private page shows our own words and hides the rest", () => {
  const { text } = hider(true);
  assert.equal(text(" Your  tickets\n", inside(false)), " Your  tickets\n");
  assert.equal(text("Abel Tesfaye", inside(false)), "**** *******");
  assert.equal(text("አበበ 0911", inside(false)), "*** ****");
  assert.equal(text("Your tickets, Abel", inside(false)), "**** ******** ****");
  assert.equal(text(".a{color:red}", { tagName: "STYLE" }), ".a{color:red}");
});

test("a public page is shown, apart from marked parts", () => {
  const { text, attribute } = hider(false);
  assert.equal(text("Jazz Night", inside(false)), "Jazz Night");
  assert.equal(text("Your tickets", inside(true)), "**** *******");
  assert.equal(attribute("src", "https://cdn.test/a.jpg", inside(false)), "https://cdn.test/a.jpg");
  assert.equal(attribute("src", "https://cdn.test/a.jpg", inside(true)), "");
});

test("attributes on a private page give nothing away", () => {
  const at = (name, value) => hider(true).attribute(name, value, inside(false));
  assert.equal(at("aria-label", "Order of Abel"), "***** ** ****");
  assert.equal(at("placeholder", "Search orders"), "Search orders");
  assert.equal(at("href", "tel:+251911000000"), "#");
  assert.equal(at("href", "mailto:a@b.test"), "#");
  assert.equal(at("href", `/admin/orders/${ID}?q=abel`), `${ORIGIN}/admin/orders/:orderId`);
  assert.equal(at("href", "/assets/main-x.css"), "/assets/main-x.css");
  assert.equal(at("src", "data:image/png;base64,AAAA"), "");
  assert.equal(at("src", "blob:https://paysso.et/1"), "");
  assert.equal(at("src", "https://cdn.test/face.jpg"), "");
  assert.equal(at("src", "/api/qr/1.png"), "");
  assert.equal(at("src", "/P_logo.svg"), "/P_logo.svg");
  assert.equal(at("style", "color:red;background:url(https://cdn.test/face.jpg)"), "color:red;background:none");
  assert.equal(at("class", "flex gap-2"), "flex gap-2");
  assert.equal(at("aria-expanded", "true"), "true");
});

test("addresses lose their search part, and ids on private pages", () => {
  assert.equal(cleanUrl(`${ORIGIN}/event?q=abel#x`, ORIGIN), `${ORIGIN}/event`);
  assert.equal(cleanUrl(`${ORIGIN}/tickets_home/${ID}`, ORIGIN), `${ORIGIN}/tickets_home/:ticketId`);
  assert.equal(cleanUrl(`${ORIGIN}/events/jazz-${ID}`, ORIGIN), `${ORIGIN}/events/jazz-${ID}`);
});

test("the word list holds what is written on screens, not names from data", () => {
  const code = `import x from "Module"; const a = <p className="Big">Hello
    there {name} <b title="Close it">x</b></p>; const cls = "flex row"; const l = "Total sales";`;
  assert.deepEqual(wordsOf(code).sort(), ["Close it", "Hello there", "Total sales", "x"]);
  const all = interfaceWords();
  assert.ok(all.length > 500, `${all.length} words`);
  const people = /@|\d{7,}|\b(Abebe|Kebede|Abel|Tesfaye|John|Doe|Smith|Brooks|Sara)\b/;
  assert.deepEqual(all.filter((word) => people.test(word)), []);
});
