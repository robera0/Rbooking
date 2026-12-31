import { test } from "node:test";
import assert from "node:assert/strict";
import { mapLinkIn, placeFromMapUrl, withoutLinks } from "../utils/mapLink.js";
import { createMapPlaces } from "../service/mapPlace.service.js";

const SHORT = "https://maps.app.goo.gl/65Tz9KU2BhwmX7247";
const answer = (location) => ({ headers: new Headers(location ? { location } : {}) });

test("finds a Google Maps link, also inside other text or without https", () => {
  assert.equal(mapLinkIn(SHORT), SHORT);
  assert.equal(mapLinkIn(`Guansa Lounge ${SHORT}`), SHORT);
  assert.equal(mapLinkIn("maps.app.goo.gl/abc"), "https://maps.app.goo.gl/abc");
  assert.equal(mapLinkIn("http://goo.gl/maps/abc"), "https://goo.gl/maps/abc");
  assert.equal(mapLinkIn("https://www.google.com/maps/place/X/@9.1,38.7,17z"), "https://www.google.com/maps/place/X/@9.1,38.7,17z");
});

test("no other address is ever taken for a map link", () => {
  for (const text of [
    "Bole, Addis Ababa", "", null, { $ne: 1 },
    "https://evil.example/maps", "https://maps.app.goo.gl.evil.example/a", "https://goo.gl/other",
    "https://maps.app.goo.gl@127.0.0.1/a", "https://user:pw@maps.app.goo.gl/a", "https://maps.app.goo.gl:8080/a",
    "https://www.google.com/url?q=http://127.0.0.1", "http://127.0.0.1/maps",
  ]) assert.equal(mapLinkIn(text), null, String(text));
  // Only the Google address is taken out of a text, never what stands before it.
  assert.equal(mapLinkIn("javascript:alert(1)//maps.app.goo.gl/a"), "https://maps.app.goo.gl/a");
});

test("reads the pin, the coordinates or the place name", () => {
  const read = (url) => placeFromMapUrl(url);
  assert.equal(read("https://www.google.com/maps/search/9.000389,+38.762783/data=!18m1!1e1?entry=tts"), "9.000389,38.762783");
  assert.equal(read("https://www.google.com/maps/place/Some+Hall/@9.1,38.1,17z/data=!3m1!4b1!4m6!3d9.0123!4d38.7654"), "9.0123,38.7654");
  assert.equal(read("https://www.google.com/maps/place/Ghion+Hotel/"), "Ghion Hotel");
  assert.equal(read("https://maps.google.com?q=2QM6+9J2+Guansa,+Adwa+St,+Addis+Ababa&ftid=0x1"), "2QM6+9J2 Guansa, Adwa St, Addis Ababa");
  assert.equal(read("https://www.google.com/maps/search/?api=1&query=9.01,38.76"), "9.01,38.76");
  assert.equal(read("https://www.google.com/maps/@9.01,38.76,15z"), "9.01,38.76");
  assert.equal(read("https://www.google.com/maps/@999,38.76,15z"), null);
  assert.equal(read(SHORT), null);
});

test("text around a link is kept, the link is not", () => {
  assert.equal(withoutLinks(`Guansa Lounge ${SHORT}`), "Guansa Lounge");
  assert.equal(withoutLinks(SHORT), "");
  assert.equal(withoutLinks("Bole"), "Bole");
});

test("follows a short link once and remembers it", async () => {
  const asked = [];
  const places = createMapPlaces({
    get: async (url) => (asked.push(url), answer("https://www.google.com/maps/search/9.5,+38.5/data=x")),
  });
  assert.deepEqual(await Promise.all([places.find(SHORT), places.find(SHORT)]), ["9.5,38.5", "9.5,38.5"]);
  assert.equal(await places.find(SHORT), "9.5,38.5");
  assert.deepEqual(asked, [SHORT]);
});

test("never follows a redirect away from Google Maps, or for ever", async () => {
  const asked = [];
  const away = createMapPlaces({ get: async (url) => (asked.push(url), answer("http://169.254.169.254/latest")) });
  assert.equal(await away.find(SHORT), null);
  assert.deepEqual(asked, [SHORT]);
  let rounds = 0;
  const loop = createMapPlaces({ get: async () => (rounds++, answer(`https://maps.app.goo.gl/${rounds}`)) });
  assert.equal(await loop.find(SHORT), null);
  assert.ok(rounds <= 4);
});

test("a failure gives no place, and is tried again later", async () => {
  let clock = 0;
  let fail = true;
  const places = createMapPlaces({
    now: () => clock,
    get: async () => {
      if (fail) throw new Error("offline");
      return answer("https://www.google.com/maps/search/9.5,38.5");
    },
  });
  assert.equal(await places.find(SHORT), null);
  fail = false;
  assert.equal(await places.find(SHORT), null);
  clock += 61 * 1000;
  assert.equal(await places.find(SHORT), "9.5,38.5");
});

test("one failed try is repeated at once", async () => {
  let tries = 0;
  const places = createMapPlaces({
    get: async () => {
      tries += 1;
      if (tries === 1) throw new Error("timeout");
      return answer("https://www.google.com/maps/search/9.5,38.5");
    },
  });
  assert.equal(await places.find(SHORT), "9.5,38.5");
});
