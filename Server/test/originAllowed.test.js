import { test } from "node:test";
import assert from "node:assert/strict";
import { isOriginAllowed } from "../utils/originAllowed.js";

test("the website, extra origins and calls with no origin are allowed", () => {
  assert.ok(isOriginAllowed("https://paysso.et", ""));
  assert.ok(isOriginAllowed(undefined, ""));
  assert.ok(isOriginAllowed("https://scanner.paysso.et", " https://scanner.paysso.et ,"));
});

test("phones on the local network are allowed", () => {
  assert.ok(isOriginAllowed("http://192.168.1.20:5173", ""));
  assert.ok(isOriginAllowed("http://10.0.0.4", ""));
});

test("a domain that only starts like a local address is refused", () => {
  assert.equal(isOriginAllowed("http://192.168.evil.com", ""), false);
  assert.equal(isOriginAllowed("http://10.attacker.io:5173", ""), false);
  assert.equal(isOriginAllowed("http://192.168.1.20.nip.io", ""), false);
  assert.equal(isOriginAllowed("https://paysso.et.evil.com", ""), false);
});

test("the live server refuses local addresses", () => {
  for (const origin of ["http://192.168.1.20:5173", "http://10.0.0.4", "http://localhost:5173"]) {
    assert.equal(isOriginAllowed(origin, "", true), false, origin);
    assert.equal(isOriginAllowed(origin, "", false), true, origin);
  }
  assert.ok(isOriginAllowed("https://paysso.et", "", true));
});
