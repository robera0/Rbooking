import test from "node:test";
import assert from "node:assert/strict";
import {
  maxQuantity,
  clampQuantity,
  isTierSoldOut,
  usablePaymentMethods,
  banksOf,
  receiverLabel,
  timeLeft,
  findOrder,
  formatBirr,
} from "./checkout.js";

test("paid tickets are limited by how many are left", () => {
  assert.equal(maxQuantity({ price: 750, availableQuantity: 4 }), 4);
});

test("free tickets are capped at 4 per person", () => {
  assert.equal(maxQuantity({ price: 0, availableQuantity: 100 }), 4);
});

test("quantity stays between 1 and the maximum", () => {
  const tier = { price: 750, availableQuantity: 4 };
  assert.equal(clampQuantity(0, tier), 1);
  assert.equal(clampQuantity("", tier), 1);
  assert.equal(clampQuantity(9, tier), 4);
  assert.equal(clampQuantity("3", tier), 3);
});

test("a tier with nothing left is sold out", () => {
  assert.equal(isTierSoldOut({ availableQuantity: 0 }), true);
  assert.equal(isTierSoldOut({}), true);
  assert.equal(isTierSoldOut({ availableQuantity: 1 }), false);
});

const methods = [
  { provider: "Telebirr", accountNumber: "0911", receiverName: "Abebe Bikila" },
  { provider: "CBE", accountNumber: "1000", receiverName: "Abebe Bikila" },
  { accountNumber: "0922", receiverName: "Sara", isActive: false },
];

test("switched-off accounts are not offered", () => {
  assert.deepEqual(
    usablePaymentMethods(methods, true).map((m) => m.accountNumber),
    ["0911", "1000"],
  );
});

test("CBE accounts are hidden when the server cannot check them", () => {
  assert.deepEqual(banksOf(usablePaymentMethods(methods, false)), ["Telebirr"]);
});

test("an account with no provider counts as Telebirr", () => {
  assert.deepEqual(banksOf([{ accountNumber: "0911" }]), ["Telebirr"]);
});

test("Telebirr shows the first name, CBE the full name", () => {
  assert.equal(receiverLabel(methods[0]), "Abebe");
  assert.equal(receiverLabel(methods[1]), "Abebe Bikila");
  assert.equal(receiverLabel({}), "");
});

test("time left counts down as mm:ss", () => {
  const now = Date.parse("2026-12-11T10:00:00Z");
  assert.deepEqual(timeLeft("2026-12-11T10:28:40Z", now), {
    expired: false,
    label: "28:40",
  });
});

test("time left shows hours for long holds", () => {
  const now = Date.parse("2026-12-11T10:00:00Z");
  assert.equal(timeLeft("2026-12-11T12:05:09Z", now).label, "2:05:09");
});

test("a past deadline is expired, a missing one is unknown", () => {
  const now = Date.parse("2026-12-11T10:00:00Z");
  assert.equal(timeLeft("2026-12-11T09:59:59Z", now).expired, true);
  assert.equal(timeLeft(undefined, now), null);
});

test("an order is read from the buyer's ticket list", () => {
  const tickets = [
    {
      _id: "o1",
      totalAmount: 1500,
      quantity: 2,
      expiresAt: "2026-12-11T10:30:00Z",
      ticketId: { name: "General", eventId: { _id: "e1", name: "Solstice" } },
    },
  ];
  assert.deepEqual(findOrder(tickets, "o1"), {
    totalAmount: 1500,
    quantity: 2,
    expiresAt: "2026-12-11T10:30:00Z",
    tierName: "General",
    eventId: "e1",
    eventName: "Solstice",
  });
  assert.equal(findOrder(tickets, "nope"), null);
  assert.equal(findOrder(undefined, "o1"), null);
});

test("prices are written with separators", () => {
  assert.equal(formatBirr(1800), "1,800 Birr");
  assert.equal(formatBirr(0), "Free");
});
