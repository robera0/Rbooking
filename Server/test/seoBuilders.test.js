import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLine, scrubPrivate, truncate, eventTitle } from "../utils/seo/text.js";
import { isoOf, dateLabel } from "../utils/seo/dates.js";
import { shareImage } from "../utils/seo/image.js";
import { safeJson } from "../utils/seo/jsonLd.js";
import { parsePath } from "../utils/seo/paths.js";
import { buildEventPage } from "../utils/seo/eventPage.js";
import { notFoundPage, staticPage } from "../utils/seo/pages.js";
import { buildSitemap } from "../utils/seo/sitemap.js";
import { DEFAULT_IMAGE, SITE_URL } from "../utils/seo/site.js";

const ID = "6b1c0f851ee44857dc44e0b4";
const NOW = new Date("2026-12-25T10:00:00Z").getTime();
const event = (extra = {}) => ({
  _id: ID,
  name: "Lost in Langano",
  desc: "Music by the lake.\n\nBring   a jacket.",
  pictures: ["https://res.cloudinary.com/demo/image/upload/v17/events/a.jpg"],
  dates: { start: { dateTime: new Date("2027-01-12T16:00:00Z") }, status: { code: "onsale" } },
  links: { venues: { name: "Sabana Beach", city: "Langano", address: "Lake road" } },
  ...extra,
});
const tickets = [
  { name: "Regular", price: 500, availableQuantity: 3, totalQuantity: 40, isActive: true },
  { name: "VIP", price: 1500, availableQuantity: 0, totalQuantity: 10 },
  { name: "Old", price: 1, availableQuantity: 9, isActive: false },
];
const build = (extra, more = {}) => buildEventPage({ event: event(extra), tickets, organizerName: "Linkup Hawassa", now: NOW, ...more });
const ld = (page) => JSON.parse(page.jsonLd);
const eventLd = (page) => ld(page).find((item) => item["@type"] === "Event");

test("text is one clean line and Amharic survives", () => {
  assert.equal(cleanLine("  ሰላም \n\t ዓለም\u0000 "), "ሰላም ዓለም");
  assert.equal(truncate("one two three four", 12), "one two…");
  assert.ok([...truncate("ሀ".repeat(300), 160)].length <= 160);
});

test("phone numbers, emails, accounts and links are removed from free text", () => {
  const out = scrubPrivate("Call 0911 23 45 67 or +251-911-234567, mail a.b@example.com, pay 1000123456789, see https://t.me/x. Door 2027-01-12");
  for (const secret of ["0911", "234567", "example.com", "1000123456789", "t.me"]) assert.ok(!out.includes(secret), secret);
  assert.ok(out.includes("2027-01-12"));
  for (const phone of ["911234567", "07 11 22 33 44", "(+251) 911 234 567", "251911234567", "1000 1234 5678"]) {
    assert.ok(!/\d{2}/.test(scrubPrivate(`Ring ${phone} now`)), phone);
  }
  assert.equal(scrubPrivate("Doors 2027-01-12 19:00, 2000 seats"), "Doors 2027-01-12 19:00, 2000 seats");
});

test("titles stay near 65 characters without cutting words", () => {
  assert.equal(eventTitle("Lost in Langano", "12 Jan 2027", "Sabana Beach"), "Lost in Langano, 12 Jan 2027, Sabana Beach | Paysso");
  assert.equal(eventTitle("Lost in Langano", "12 Jan 2027", "The Very Long Name Of A Hall In The Middle Of Town"), "Lost in Langano, 12 Jan 2027 | Paysso");
  const long = eventTitle("The annual gathering of everybody who loves very long event names indeed", "12 Jan 2027", "Hall");
  assert.ok([...long].length <= 65, long);
  assert.match(long, /^The annual gathering of .*[a-z]…, 12 Jan 2027 \| Paysso$/);
});

test("dates are given in Addis time", () => {
  assert.equal(isoOf({ dateTime: "2027-01-12T22:30:00Z" }), "2027-01-13T01:30:00+03:00");
  assert.equal(isoOf({ localDate: "2027-01-12", localTime: "19:00" }), "2027-01-12T19:00:00+03:00");
  assert.equal(isoOf({ localDate: "2027-01-12" }), "2027-01-12");
  assert.equal(isoOf({}), "");
  assert.equal(dateLabel("2027-01-13T01:30:00+03:00"), "13 Jan 2027");
});

test("share pictures: Cloudinary is resized, other https is kept, the rest is the default", () => {
  const sized = "c_fill,g_auto,w_1200,h_630,q_auto,f_jpg";
  assert.equal(shareImage(["https://res.cloudinary.com/demo/image/upload/v17/events/a.jpg"]).url, `https://res.cloudinary.com/demo/image/upload/${sized}/v17/events/a.jpg`);
  assert.equal(shareImage(["http://res.cloudinary.com/demo/image/upload/w_300,c_limit/v17/a.png"]).url, `https://res.cloudinary.com/demo/image/upload/${sized}/v17/a.png`);
  assert.equal(shareImage(["https://res.cloudinary.com/demo/image/upload/my_folder/a.png"]).url, `https://res.cloudinary.com/demo/image/upload/${sized}/my_folder/a.png`);
  assert.equal(shareImage(["https://img.example.com/a.jpg"]).url, "https://img.example.com/a.jpg");
  for (const bad of ["uploads/a.jpg", "http://img.example.com/a.jpg", "javascript:alert(1)", ""]) assert.equal(shareImage([bad]).url, DEFAULT_IMAGE);
  assert.equal(shareImage(undefined).width, 1200);
});

test("JSON-LD cannot close a script tag", () => {
  const out = safeJson({ name: "</script><b>&\u2028\u2029" });
  assert.ok(!/[<>&\u2028\u2029]/.test(out));
  assert.equal(JSON.parse(out).name, "</script><b>&\u2028\u2029");
});

test("an event page holds true facts only", () => {
  const page = build();
  assert.equal(page.status, 200);
  assert.equal(page.title, "Lost in Langano, 12 Jan 2027, Sabana Beach | Paysso");
  assert.equal(page.description, "Music by the lake. Bring a jacket.");
  assert.equal(page.canonical, `${SITE_URL}/events/lost-in-langano-by-linkup-hawassa-${ID}`);
  assert.equal(page.robots, "index,follow");
  const data = eventLd(page);
  assert.equal(data.startDate, "2027-01-12T19:00:00+03:00");
  assert.equal(data.eventStatus, "https://schema.org/EventScheduled");
  assert.equal(data.location.name, "Sabana Beach");
  assert.equal(data.organizer.name, "Linkup Hawassa");
  assert.deepEqual(data.offers.map((o) => [o.name, o.price, o.priceCurrency, o.availability.split("/").pop()]), [["Regular", 500, "ETB", "InStock"], ["VIP", 1500, "ETB", "SoldOut"]]);
  assert.ok(!page.jsonLd.includes("40"), "no ticket counts");
  assert.ok(!("performer" in data) && !("aggregateRating" in data));
  assert.ok(ld(page).some((item) => item["@type"] === "BreadcrumbList"));
});

test("everything Google asks for is there when the organizer gave it", () => {
  const data = eventLd(build(
    { artist: { name: "Aster", supporting: ["Opener", "", "Aster"] }, createdAt: new Date("2026-12-01T06:00:00Z"), dates: { ...event().dates, end: { dateTime: new Date("2027-01-12T20:00:00Z") } } },
    { organizerId: "6b1c0f851ee44857dc44e0aa" },
  ));
  assert.deepEqual(data.performer.map((p) => p.name), ["Aster", "Opener"]);
  assert.equal(data.organizer.url, `${SITE_URL}/organizers/linkup-hawassa-6b1c0f851ee44857dc44e0aa`);
  assert.ok(data.offers.every((o) => o.validFrom === "2026-12-01T09:00:00+03:00"));
  assert.equal(data.endDate, "2027-01-12T23:00:00+03:00");
});

test("a set sales date wins over the day the event was made", () => {
  const data = eventLd(build({ createdAt: new Date("2026-12-01T06:00:00Z"), sales: { public: { startDateTime: new Date("2026-12-20T06:00:00Z") } } }));
  assert.equal(data.offers[0].validFrom, "2026-12-20T09:00:00+03:00");
});

test("a postponed event keeps its end only while its first date stands", () => {
  const start = { dateTime: new Date("2027-01-12T16:00:00Z") };
  const dates = { start, end: { dateTime: new Date("2027-01-12T20:00:00Z") }, status: { code: "postponed" }, dateTbd: true };
  assert.equal(eventLd(build({ dates: { ...dates, postponedFrom: start } })).endDate, "2027-01-12T23:00:00+03:00");
  assert.equal(eventLd(build({ dates: { ...dates, postponedFrom: { dateTime: new Date("2027-01-05T16:00:00Z") } } })).endDate, undefined);
});

test("the poster is the exact picture the event page draws first", () => {
  assert.equal(build().poster, "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_1080/v17/events/a.jpg");
  assert.equal(build({ pictures: ["uploads/a.jpg"] }).poster, "");
});

test("names with quotes and tags stay plain text", () => {
  const page = build({ name: `"><script>alert(1)</script>` });
  assert.ok(page.body.heading.includes("<script>"));
  assert.ok(!page.jsonLd.includes("<"));
});

test("ended, cancelled and postponed events say so", () => {
  const ended = build({ dates: { start: { dateTime: new Date("2026-01-01T16:00:00Z") } } });
  assert.match(ended.description, /^This event has ended\./);
  assert.ok(eventLd(ended).offers.every((o) => o.availability === "https://schema.org/OutOfStock"));
  const cancelled = build({ dates: { ...event().dates, status: { code: "cancelled" } } });
  assert.equal(eventLd(cancelled).eventStatus, "https://schema.org/EventCancelled");
  assert.ok(eventLd(cancelled).offers.every((o) => o.availability === "https://schema.org/OutOfStock"));
  const from = { dateTime: new Date("2027-01-05T16:00:00Z") };
  const tbd = build({ dates: { ...event().dates, status: { code: "postponed" }, dateTbd: true, postponedFrom: from } });
  assert.equal(eventLd(tbd).eventStatus, "https://schema.org/EventPostponed");
  assert.equal(eventLd(tbd).startDate, "2027-01-05T19:00:00+03:00");
  assert.equal(tbd.title, "Lost in Langano, Sabana Beach | Paysso");
  const moved = build({ dates: { ...event().dates, status: { code: "postponed" }, postponedFrom: from } });
  assert.equal(eventLd(moved).eventStatus, "https://schema.org/EventRescheduled");
  assert.equal(eventLd(moved).previousStartDate, "2027-01-05T19:00:00+03:00");
});

test("an event with no date has no Event data, and a venue that is only a link is left out", () => {
  const page = build({ dates: {}, desc: "", links: { venues: { name: "https://maps.app.goo.gl/x" } } });
  assert.equal(eventLd(page), undefined);
  assert.equal(page.title, "Lost in Langano | Paysso");
  assert.equal(page.description, "Tickets and details for Lost in Langano on Paysso.");
});

test("addresses are read the way the app routes them", () => {
  assert.deepEqual(parsePath("/"), { kind: "home" });
  assert.deepEqual(parsePath("/Event/"), { kind: "events" });
  assert.deepEqual(parsePath(`/events/old-name-${ID}/tickets/abc`), { kind: "event", id: ID });
  assert.deepEqual(parsePath(`/events/${ID}?ref=A`), { kind: "event", id: ID });
  assert.deepEqual(parsePath(`/organizers/linkup-${ID}/`), { kind: "organizer", id: ID });
  for (const bad of ["/nope", "/events", "/events/abc", "events", "//x", undefined, ["/"], `/${"a".repeat(400)}`]) assert.deepEqual(parsePath(bad), { kind: "unknown" });
});

test("static and unknown pages", () => {
  const home = staticPage("home", [event()]);
  assert.equal(home.canonical, `${SITE_URL}/`);
  assert.deepEqual(ld(home).map((item) => item["@type"]), ["Organization", "WebSite"]);
  assert.equal(home.body.links[0].href, `${SITE_URL}/events/lost-in-langano-${ID}`);
  assert.equal(staticPage("sports").robots, "noindex");
  const gone = notFoundPage();
  assert.deepEqual([gone.status, gone.robots, gone.canonical, gone.jsonLd], [404, "noindex", "", ""]);
});

test("the sitemap is valid and escaped", () => {
  const xml = buildSitemap([{ loc: `${SITE_URL}/?a&<`, lastmod: new Date("2026-12-01T10:00:00Z") }, { loc: `${SITE_URL}/x` }]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.ok(xml.includes("?a&amp;&lt;</loc><lastmod>2026-12-01</lastmod>"));
  assert.ok(xml.trim().endsWith("</urlset>"));
});
