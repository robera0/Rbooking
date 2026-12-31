import test from "node:test";
import assert from "node:assert/strict";
import { keepReturn, pathOf, readReturn, takeReturn } from "./returnTo.js";
import { clearDraft, localPhone, readDraft, saveDraft } from "./orderDraft.js";
import { takeEarlyEvent } from "./earlyEvent.js";
import { organizerPath } from "./eventLink.js";
import { eventFilesOf } from "../../vite.eventFiles.js";

const makeStore = () => {
  const kept = new Map();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
};
const ID = "6b1c0f851ee44857dc44e0b4";

test("the place is kept once, with its question part, for half an hour", () => {
  const store = makeStore();
  keepReturn(pathOf({ pathname: `/events/${ID}`, search: "?ref=A" }), { store, now: 0 });
  assert.equal(readReturn({ store, now: 1000 }), `/events/${ID}?ref=A`);
  assert.equal(readReturn({ store, now: 31 * 60000 }), "");
  assert.equal(takeReturn({ store, now: 1000 }), `/events/${ID}?ref=A`);
  assert.equal(takeReturn({ store, now: 1000 }), "");
});

test("never another website, and never back to signing in", () => {
  const store = makeStore();
  for (const path of ["//evil.example", "/\\evil.example", "https://evil.example", "/login", "/google-auth?code=1", "/complete-profile", "", null, 5]) {
    keepReturn("/event", { store });
    keepReturn(path, { store });
    assert.equal(readReturn({ store }), "", String(path));
    store.setItem("paysso:return-to", JSON.stringify({ path, at: Date.now() }));
    assert.equal(readReturn({ store }), "", String(path));
  }
  assert.equal(pathOf({ pathname: "/login" }), "");
  assert.equal(pathOf(undefined), "");
});

test("the chosen tickets come back only for the same event", () => {
  const store = makeStore();
  saveDraft({ eventId: ID, ticketId: "t1", quantity: 3, phone: "0911 234 567" }, { store, now: 0 });
  assert.equal(readDraft(ID, { store, now: 5 }).quantity, 3);
  assert.equal(readDraft("other", { store, now: 5 }), null);
  assert.equal(readDraft(ID, { store, now: 61 * 60000 }), null);
  clearDraft({ store });
  assert.equal(readDraft(ID, { store, now: 5 }), null);
});

test("a saved phone is shown the way people write it", () => {
  for (const phone of ["+251911234567", "0911234567", "911 23 45 67"]) assert.equal(localPhone(phone), "0911 234 567");
  for (const phone of [undefined, "", "12345"]) assert.equal(localPhone(phone), "");
});

test("the early answer is used once, and only for its own address", async () => {
  const holder = { __payssoEarly: { path: "/api/events/a", answer: Promise.resolve({ event: 1 }) } };
  assert.equal(takeEarlyEvent("/api/events/b", holder), null);
  assert.deepEqual(await takeEarlyEvent("/api/events/a", holder), { event: 1 });
  assert.equal(takeEarlyEvent("/api/events/a", holder), null);
});

test("the organizer's link uses the profile id", () => {
  assert.equal(organizerPath({ profileId: ID, organizationName: "Linkup Hawassa" }), `/organizers/linkup-hawassa-${ID}`);
  assert.equal(organizerPath({ _id: ID, organizationName: "ሊንክ" }), `/organizers/${ID}`);
});

test("only files the first page has not already got are fetched early", () => {
  const bundle = {
    "main.js": { fileName: "main.js", imports: ["react.js"] },
    "react.js": { fileName: "react.js", imports: [] },
    "event.js": { fileName: "event.js", facadeModuleId: "/x/user/EventInfo.jsx", imports: ["react.js", "map.js"], viteMetadata: { importedCss: new Set(["event.css"]) } },
    "map.js": { fileName: "map.js", imports: ["event.js"] },
  };
  assert.deepEqual(eventFilesOf(bundle, "main.js"), ["/event.js", "/map.js", "/event.css"]);
  assert.deepEqual(eventFilesOf({}, "main.js"), []);
});
