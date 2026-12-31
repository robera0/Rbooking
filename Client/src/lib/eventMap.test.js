import { test } from "node:test";
import assert from "node:assert/strict";
import { addressOf, eventMap, mapLinkOf, venueText } from "./eventMap.js";

const LINK = "https://maps.app.goo.gl/65Tz9KU2BhwmX7247";
const at = (venues) => ({ links: { venues } });
const party = at({ name: LINK, city: "Addis Ababa", address: "Around Dembel" });
const club = at({ name: "Guansa Lounge", city: "Addis Ababa", address: LINK });

test("a pasted link is found in the name or the address, and only from Google Maps", () => {
  assert.equal(mapLinkOf(party), LINK);
  assert.equal(mapLinkOf(club), LINK);
  assert.equal(mapLinkOf(at({ name: "Ama Park" })), null);
  assert.equal(mapLinkOf(at({ name: "https://evil.example/maps" })), null);
  assert.equal(mapLinkOf(at({ name: "https://maps.app.goo.gl@evil.example/a" })), null);
  assert.equal(mapLinkOf(undefined), null);
});

test("places are shown as words, never as a link", () => {
  assert.equal(venueText(party), "Around Dembel, Addis Ababa");
  assert.equal(venueText(club), "Guansa Lounge, Addis Ababa");
  assert.equal(venueText(at({ name: LINK, city: "Hawassa" })), "Hawassa");
  assert.equal(venueText(at({ name: `Ama Park ${LINK}`, city: "Hawassa" })), "Ama Park, Hawassa");
  assert.equal(venueText({}), "");
  assert.equal(addressOf(club), "");
});

test("the map shows the linked place, and opens the organizer's own link", () => {
  const map = eventMap(party, "9.000389,38.762783");
  assert.equal(map.openUrl, LINK);
  assert.match(map.embedUrl, /q=9\.000389%2C38\.762783&.*output=embed/);
});

test("without a link the map searches for the written place", () => {
  const map = eventMap(at({ name: "Ama Park", address: "Loke", city: "Hawassa" }));
  assert.match(map.embedUrl, /q=Ama%20Park%2C%20Loke%2C%20Hawassa&/);
  assert.match(map.openUrl, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Ama%20Park/);
  assert.equal(eventMap({}), null);
});
