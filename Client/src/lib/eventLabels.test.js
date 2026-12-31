import { test } from "node:test";
import assert from "node:assert/strict";
import { lowestOpenPrice, venueNameOf } from "./eventLabels.js";

const tier = (price, availableQuantity, isActive = true) => ({ price, availableQuantity, isActive });

test("the price is the cheapest ticket that can still be bought", () => {
  assert.equal(lowestOpenPrice({ tickets: [tier(250, 0), tier(350, 341), tier(800, 10)], priceRanges: [{ min: 250 }] }), 350);
  assert.equal(lowestOpenPrice({ tickets: [tier(799, 5, false), tier(999, 50)], priceRanges: [{ min: 799, isActive: false }] }), 999);
});

test("a ticket with an unknown seat count still counts, and free is a price", () => {
  assert.equal(lowestOpenPrice({ tickets: [{ price: 300 }] }), 300);
  assert.equal(lowestOpenPrice({ tickets: [tier(0, 10), tier(200, 10)] }), 0);
});

test("without tickets on sale the listed prices are used, active ones first", () => {
  assert.equal(lowestOpenPrice({ priceRanges: [{ min: 700, isActive: false }, { min: 900, isActive: true }] }), 900);
  assert.equal(lowestOpenPrice({ tickets: [tier(500, 0)], priceRanges: [{ min: 500 }] }), 500);
  assert.equal(lowestOpenPrice({ price: 120 }), 120);
  assert.equal(lowestOpenPrice({}), null);
  assert.equal(lowestOpenPrice(undefined), null);
});

test("a pasted map link is never shown as the venue", () => {
  const venues = { name: "https://maps.app.goo.gl/abc", city: "Addis Ababa" };
  assert.equal(venueNameOf({ links: { venues }, locale: "ETH" }), "Addis Ababa");
  assert.equal(venueNameOf({ links: { venues: { ...venues, address: "Around Dembel" } } }), "Around Dembel");
  assert.equal(venueNameOf({ links: { venues: { name: "Ama Park", city: "Hawassa" } } }), "Ama Park");
  assert.equal(venueNameOf({ locale: "Bole Atlas" }), "Bole Atlas");
  assert.equal(venueNameOf({}), "");
});
