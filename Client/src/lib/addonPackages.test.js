import { test } from "node:test";
import assert from "node:assert/strict";
import { priceLine, buildOrder, itemLabel } from "./addonPackages.js";
import * as server from "../../../Server/utils/addonPackages.js";

const tiered = {
  id: "a", kind: "wristband", minQuantity: 1, maxQuantity: 10000,
  pricing: { mode: "per_unit", unitPrice: 15, tiers: [{ minQuantity: 100, unitPrice: 12 }, { minQuantity: 500, unitPrice: 10 }] },
};
const pack = {
  id: "b", kind: "gate_staff", minQuantity: 1, maxQuantity: 5,
  pricing: { mode: "bundle", bundleQuantity: 2, bundlePrice: 250.555 },
};

test("the preview charges exactly what the server does", () => {
  for (const pkg of [tiered, pack]) {
    for (const q of [1, 3, 99, 100, 499, 500, 10000]) {
      const { units, unitPrice, subtotal } = server.priceLine(pkg, q);
      assert.deepEqual(priceLine(pkg, q), { units, unitPrice, subtotal });
    }
  }
});

test("an order adds up the filled-in packages and ignores empty ones", () => {
  const order = buildOrder([tiered, pack], { a: "100", b: "" });
  assert.equal(order.total, 1200);
  assert.deepEqual(order.items, [{ packageId: "a", quantity: 100 }]);
  assert.equal(order.invalid, false);
  assert.equal(buildOrder([tiered, pack], { a: "0" }).items.length, 0);
});

test("quantities outside a package's limits block the order", () => {
  for (const typed of [{ b: "6" }, { a: "1.5" }, { a: "-1" }, { a: "abc" }]) {
    assert.equal(buildOrder([tiered, pack], typed).invalid, true, JSON.stringify(typed));
  }
});

test("past orders are named, old ones by their kind", () => {
  assert.equal(itemLabel({ type: "gate_staff", packageName: "2-for-1", pricingMode: "bundle", quantity: 3, units: 6 }), "2-for-1 x 3 (6 people)");
  assert.equal(itemLabel({ type: "wristband", quantity: 10 }), "Wristbands x 10");
});
