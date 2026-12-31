import test from "node:test";
import assert from "node:assert/strict";
import { channelOf, readSource } from "./source.js";

test("the channel comes from the tag first, then the referrer", () => {
  assert.equal(channelOf({ utmSource: "Instagram", host: "google.com" }), "instagram");
  assert.equal(channelOf({ host: "l.instagram.com" }), "instagram");
  assert.equal(channelOf({ host: "m.facebook.com" }), "facebook");
  assert.equal(channelOf({ host: "t.me" }), "telegram");
  assert.equal(channelOf({ host: "www.google.com.et" }), "google");
  assert.equal(channelOf({ host: "t.co" }), "x");
  assert.equal(channelOf({ host: "wa.me" }), "whatsapp");
  assert.equal(channelOf({ host: "vm.tiktok.com" }), "tiktok");
  assert.equal(channelOf({}), "direct");
  assert.equal(channelOf({ host: "blog.example.com" }), "other");
  assert.equal(channelOf({ surface: "telegram" }), "telegram");
});

test("only the referrer's host and the campaign tags are kept", () => {
  const source = readSource({
    search: "?utm_source=tiktok&utm_campaign=new_year&ref=abel25&token=secret",
    referrer: "https://www.tiktok.com/@someone?x=1",
    ownHost: "paysso.et",
    surface: "web",
  });
  assert.deepEqual(source, {
    channel: "tiktok", referrer: "www.tiktok.com", utmSource: "tiktok", utmMedium: "", utmCampaign: "new_year", ref: "ABEL25",
  });
  assert.equal(readSource({ referrer: "https://paysso.et/event", ownHost: "paysso.et" }).channel, "direct");
});
