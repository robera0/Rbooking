import { test } from "node:test";
import assert from "node:assert/strict";
import { sizedImage } from "./imageUrl.js";

const BASE = "https://res.cloudinary.com/demo/image/upload/";

test("asks Cloudinary for a resized, compressed copy of an uploaded poster", () => {
  assert.equal(
    sizedImage(`${BASE}v1796640553/abc.png`, 800),
    `${BASE}f_auto,q_auto,c_limit,w_800/v1796640553/abc.png`,
  );
});

test("leaves a Cloudinary link that already has settings alone", () => {
  const url = `${BASE}w_100/v1/abc.png`;
  assert.equal(sizedImage(url, 800), url);
});

test("leaves other images alone", () => {
  for (const url of ["/datebackground.jpg", "https://images.unsplash.com/photo-1?w=1200", "https://api.paysso.et/uploads/a.jpg"]) {
    assert.equal(sizedImage(url, 800), url);
  }
});

test("passes missing values through", () => {
  assert.equal(sizedImage(undefined, 800), undefined);
  assert.equal(sizedImage("", 800), "");
});
