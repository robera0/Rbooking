import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import am from "../../src/i18n/am/index.js";
import { backStack, eventAppLink, routeFromStartParam, startParamOf } from "./route.js";

test("a copied event link leads back to that event in the app", () => {
  const event = { _id: "a".repeat(24), name: "Big Night" };
  const link = eventAppLink(event, "https://t.me/PayssoTestBot/app?startapp=e_", "https://paysso.test");
  assert.equal(link, `https://t.me/PayssoTestBot/app?startapp=e_${event._id}`);
  assert.deepEqual(routeFromStartParam(new URL(link).searchParams.get("startapp")), { name: "event", eventId: event._id });
  assert.equal(eventAppLink(event, undefined, "https://paysso.test"), `https://paysso.test/events/big-night-${event._id}`);
});
import { setTimeFormat } from "../../src/lib/timeFormat.js";
import { groupEvents, placeLabel, priceLabel, searchEvents, whenLabel, closedReason } from "./events.js";
import { safeNext } from "../../src/lib/safeNext.js";

const ID = "6b1c0f851ee44857dc44e0b4";

test("a link to an event opens that event, with the list behind it", () => {
  assert.deepEqual(routeFromStartParam(`e_${ID}`), { name: "event", eventId: ID });
  assert.deepEqual(routeFromStartParam("tickets"), { name: "tickets" });
  assert.deepEqual(backStack(routeFromStartParam(`e_${ID}`)), [{ name: "events" }, { name: "event", eventId: ID }]);
  for (const junk of ["", undefined, "e_123", `e_${ID}/../x`, "admin"]) {
    assert.deepEqual(backStack(routeFromStartParam(junk)), [{ name: "events" }]);
  }
});

test("a button in the bot's chat opens its screen, and a link wins over it", () => {
  assert.equal(startParamOf({ startParam: "" }, "?open=tickets"), "tickets");
  assert.equal(startParamOf({ startParam: `e_${ID}` }, "?open=tickets"), `e_${ID}`);
  assert.equal(startParamOf({}, ""), "");
});

const NOW = Date.parse("2027-01-06T09:00:00Z");
const event = (name, day, extra = {}) => ({
  _id: name,
  name,
  dates: { start: { dateTime: `2027-01-${day}T16:00:00Z` }, ...extra.dates },
  links: { venues: { name: "Sample Hall", city: "Bole" } },
  tickets: [{ price: 500, availableQuantity: 5 }],
  ...extra.event,
});

test("the list leaves out finished and cancelled events and sorts by date", () => {
  const groups = groupEvents(
    [
      event("later", "22"),
      event("soon", "09"),
      event("past", "01"),
      event("off", "09", { event: { status: "cancelled" } }),
      event("tbd", "02", { dates: { dateTbd: true, status: { code: "postponed" } } }),
    ],
    NOW,
  );
  assert.deepEqual(groups.map((g) => [g.title, g.events.map((e) => e.name)]), [
    ["This week", ["soon"]],
    ["Coming up", ["later", "tbd"]],
  ]);
  assert.deepEqual(groupEvents([], NOW), []);
});

test("search looks at the name and the place", () => {
  const events = [event("Addis Jazz Night", "09"), event("Startup Meetup", "10")];
  assert.deepEqual(searchEvents(events, " jazz ").map((e) => e.name), ["Addis Jazz Night"]);
  assert.equal(searchEvents(events, "bole").length, 2);
  assert.equal(searchEvents(events, "").length, 2);
});

test("the price is the cheapest ticket that can still be bought", () => {
  const tier = (price, availableQuantity) => ({ price, availableQuantity });
  assert.equal(priceLabel([tier(250, 0), tier(350, 341), tier(800, 10)]), "From 350 Birr");
  assert.equal(priceLabel([tier(250, 0), tier(350, 341)]), "350 Birr");
  assert.equal(priceLabel([tier(0, 0), tier(350, 5)]), "350 Birr");
  assert.equal(priceLabel([tier(0, 3), tier(350, 5)]), "Free");
});

test("price, date and closed labels", () => {
  assert.equal(priceLabel([{ price: 500 }, { price: 150 }]), "From 150 Birr");
  assert.equal(priceLabel([{ price: 0 }]), "Free");
  assert.equal(priceLabel([{ price: 1200 }]), "1,200 Birr");
  assert.equal(priceLabel([{ price: 5, isActive: false }]), "");
  assert.match(whenLabel(event("a", "09")), /Jan 9, 19:00$/);
  setTimeFormat("et");
  assert.match(whenLabel(event("a", "09")), /Jan 9, 1:00 evening$/);
  assert.match(whenLabel(event("a", "09"), { named: true }), /1:00 evening \(Ethiopian time\)$/);
  setTimeFormat("24");
  assert.equal(closedReason(event("a", "09"), NOW), "");
  assert.equal(closedReason(event("a", "01"), NOW), "This event has already passed");
  assert.equal(closedReason({ status: "cancelled" }, NOW), "This event was cancelled");
});

test("only a ticket page of this site can follow a sign-in", () => {
  assert.equal(safeNext(`/tickets_home/verify/${ID}`), `/tickets_home/verify/${ID}`);
  for (const bad of [null, "", "//evil.example", "https://evil.example", "/\\evil.example", "/tickets_home/verify/../admin", "/admin"]) {
    assert.equal(safeNext(bad), "");
  }
});

const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const url = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir);
    if (entry.isDirectory()) return sources(url);
    return /\.jsx?$/.test(entry.name) && !entry.name.endsWith(".test.js") ? [url] : [];
  });

test("every text in the mini app has an Amharic translation", () => {
  // Plain calls, and `tx(condition ? "one" : "other")`.
  const CALL = /\btx\(\s*(?:(?:[^()"]|\([^()"]*\))*?\?\s*)?"([^"\\]+)"(?:\s*:\s*"([^"\\]+)")?/g;
  const used = sources(new URL("../", import.meta.url)).flatMap((url) =>
    [...readFileSync(url, "utf8").matchAll(CALL)].flatMap((match) => match.slice(1).filter(Boolean)),
  );
  assert.ok(used.length > 40);
  assert.deepEqual([...new Set(used)].filter((text) => !am[text]), []);
});

test("only tg.js touches Telegram's script", () => {
  const offenders = sources(new URL("../", import.meta.url))
    .filter((url) => !url.pathname.endsWith("/tg.js") && /window\.Telegram|Telegram\.WebApp/.test(readFileSync(url, "utf8")))
    .map((url) => url.pathname);
  assert.deepEqual(offenders, []);
});

test("a pasted map link is not shown as the place", () => {
  const venues = { name: "https://maps.app.goo.gl/abc", address: "Around Dembel", city: "Addis Ababa" };
  assert.equal(placeLabel({ links: { venues } }), "Around Dembel, Addis Ababa");
});
