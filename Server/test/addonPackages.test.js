import { test } from "node:test";
import assert from "node:assert/strict";
import {
  priceLine,
  priceSummary,
  unitLabelFor,
  legacyPackages,
  resolvePackages,
} from "../utils/addonPackages.js";
import { parsePackages } from "../utils/addonPackageSchema.js";
import { priceItems } from "../utils/addonPricing.js";
import { normalizeAddons } from "../models/platformSetting.model.js";

const tiered = {
  id: "p1",
  kind: "wristband",
  name: "Plain",
  enabled: true,
  pricing: {
    mode: "per_unit",
    unitPrice: 15,
    tiers: [
      { minQuantity: 100, unitPrice: 12 },
      { minQuantity: 500, unitPrice: 10 },
    ],
  },
  minQuantity: 1,
  maxQuantity: 10000,
};
const bundle = {
  id: "p2",
  kind: "gate_staff",
  name: "2-for-1",
  enabled: true,
  pricing: { mode: "bundle", bundleQuantity: 2, bundlePrice: 250 },
  minQuantity: 1,
  maxQuantity: 100,
};

// ---- pricing ----
test("per unit tiers apply to all units, exactly at each minQuantity", () => {
  const unit = (q) => priceLine(tiered, q).unitPrice;
  assert.equal(unit(1), 15);
  assert.equal(unit(99), 15);
  assert.equal(unit(100), 12);
  assert.equal(unit(499), 12);
  assert.equal(unit(500), 10);
  assert.equal(unit(10000), 10);
  assert.deepEqual(priceLine(tiered, 100), { quantity: 100, units: 100, unitPrice: 12, subtotal: 1200 });
  assert.equal(priceLine(tiered, 99).subtotal, 1485);
});

test("per unit without tiers and with rounding", () => {
  const p = { ...tiered, pricing: { mode: "per_unit", unitPrice: 0.333, tiers: [] } };
  assert.equal(priceLine(p, 3).subtotal, 1);
  assert.equal(priceLine({ ...p, pricing: { mode: "per_unit", unitPrice: 1.005 } }, 1).subtotal, 1.01);
});

test("bundle pricing delivers bundles x bundleQuantity units", () => {
  assert.deepEqual(priceLine(bundle, 3), { quantity: 3, units: 6, unitPrice: 250, subtotal: 750 });
});

test("unit labels and price summaries", () => {
  assert.equal(unitLabelFor(tiered), "per wristband");
  assert.equal(unitLabelFor({ ...tiered, kind: "gate_staff" }), "per person per event");
  assert.equal(unitLabelFor(bundle), "per bundle");
  assert.equal(priceSummary(tiered), "ETB 15 each, ETB 12 from 100, ETB 10 from 500");
  assert.equal(priceSummary(bundle), "2 for ETB 250");
});

// ---- legacy ----
test("legacy price fields become default packages, and are ignored once packages are saved", () => {
  const legacy = {
    wristband: { enabled: true, pricePerUnit: 5 },
    gateStaff: { enabled: false, pricePerPerson: 250 },
  };
  const pk = legacyPackages(legacy);
  assert.deepEqual(pk.map((p) => [p.id, p.kind, p.enabled, p.pricing.unitPrice]), [
    ["legacy-wristband", "wristband", true, 5],
    ["legacy-gate-staff", "gate_staff", false, 250],
  ]);
  assert.deepEqual(legacyPackages({}), []);
  assert.deepEqual(legacyPackages({ wristband: { enabled: false, pricePerUnit: 0 } }), []);
  assert.equal(resolvePackages({ ...legacy, packages: [tiered], packagesSaved: true }).length, 1);
  assert.equal(resolvePackages({ ...legacy, packages: [], packagesSaved: true }).length, 0);
  assert.equal(resolvePackages({ ...legacy, packages: [] }).length, 2);
});

test("normalizeAddons keeps legacy fields and synthesizes packages", () => {
  const n = normalizeAddons({ wristband: { enabled: true, pricePerUnit: 5 } });
  assert.equal(n.wristband.pricePerUnit, 5);
  assert.equal(n.packages[0].id, "legacy-wristband");
  assert.equal(n.packages[0].unitLabel, "per wristband");
  assert.deepEqual(normalizeAddons(undefined).packages, []);
});

// ---- validation ----
const bad = (input) => assert.throws(() => parsePackages(input), (e) => e.statusCode === 400);
const good = { kind: "wristband", name: "A", pricing: { mode: "per_unit", unitPrice: 5 } };

test("parsePackages fills defaults and ids", () => {
  const [p] = parsePackages([{ ...good, name: "  Plain  " }]);
  assert.match(p.id, /^pkg_[a-z0-9]+$/);
  assert.equal(p.name, "Plain");
  assert.equal(p.minQuantity, 1);
  assert.equal(p.maxQuantity, 10000);
  assert.deepEqual(p.pricing, { mode: "per_unit", unitPrice: 5, tiers: [] });
  const [g] = parsePackages([{ ...good, kind: "gate_staff" }]);
  assert.equal(g.maxQuantity, 100);
  const [b] = parsePackages([{ kind: "gate_staff", name: "B", pricing: { mode: "bundle", bundleQuantity: 2, bundlePrice: 9 } }]);
  assert.equal(b.maxQuantity, 100);
  assert.equal(parsePackages([{ ...good, id: "keep-me" }])[0].id, "keep-me");
});

test("parsePackages rejects invalid packages", () => {
  const withPricing = (pricing) => [{ ...good, pricing }];
  bad("nope");
  bad([{ ...good, kind: "banner" }]);
  bad([{ ...good, name: "" }]);
  bad([{ ...good, name: "x".repeat(61) }]);
  bad([{ ...good, description: "x".repeat(201) }]);
  bad([{ ...good, badge: "x".repeat(25) }]);
  bad([{ ...good, enabled: "yes" }]);
  bad(withPricing({ mode: "magic", unitPrice: 1 }));
  bad(withPricing({ mode: "per_unit", unitPrice: -1 }));
  bad(withPricing({ mode: "per_unit", unitPrice: "abc" }));
  bad(withPricing({ mode: "per_unit", unitPrice: 10_000_001 }));
  bad(withPricing({ mode: "per_unit", unitPrice: 5, tiers: [{ minQuantity: 10, unitPrice: 4 }, { minQuantity: 10, unitPrice: 3 }] }));
  bad(withPricing({ mode: "per_unit", unitPrice: 5, tiers: [{ minQuantity: 50, unitPrice: 4 }, { minQuantity: 10, unitPrice: 3 }] }));
  bad(withPricing({ mode: "per_unit", unitPrice: 5, tiers: Array.from({ length: 7 }, (_, i) => ({ minQuantity: i + 2, unitPrice: 1 })) }));
  bad(withPricing({ mode: "per_unit", unitPrice: 5, tiers: [{ minQuantity: 1.5, unitPrice: 4 }] }));
  bad(withPricing({ mode: "bundle", bundleQuantity: 0, bundlePrice: 5 }));
  bad(withPricing({ mode: "bundle", bundleQuantity: 1001, bundlePrice: 5 }));
  bad(withPricing({ mode: "bundle", bundleQuantity: 2 }));
  bad([{ ...good, minQuantity: 0 }]);
  bad([{ ...good, minQuantity: 5, maxQuantity: 4 }]);
  bad([{ ...good, maxQuantity: 10001 }]);
  bad([{ ...good, kind: "gate_staff", maxQuantity: 101 }]);
  bad([{ kind: "gate_staff", name: "B", maxQuantity: 101, pricing: { mode: "bundle", bundleQuantity: 2, bundlePrice: 9 } }]);
  bad([{ ...good, id: "a" }, { ...good, id: "a" }]);
  bad(Array.from({ length: 31 }, (_, i) => ({ ...good, name: `P${i}` })));
  assert.equal(parsePackages(Array.from({ length: 30 }, (_, i) => ({ ...good, name: `P${i}` }))).length, 30);
});

// ---- ordering ----
const addons = (packages) => ({ packages, packagesSaved: true });

test("priceItems prices by package and ignores client prices", () => {
  const { items, totalAmount } = priceItems(
    [{ packageId: "p1", quantity: 100, unitPrice: 0.01, subtotal: 1 }, { packageId: "p2", quantity: 2 }],
    addons([tiered, bundle]),
  );
  assert.equal(totalAmount, 1700);
  assert.deepEqual(items[0], {
    type: "wristband", packageId: "p1", packageName: "Plain", pricingMode: "per_unit",
    quantity: 100, units: 100, unitPrice: 12, subtotal: 1200,
  });
  assert.equal(items[1].units, 4);
  assert.equal(items[1].pricingMode, "bundle");
});

test("priceItems rejects bad orders", () => {
  const a = addons([tiered, bundle, { ...tiered, id: "off", enabled: false }, { ...tiered, id: "min", minQuantity: 10, maxQuantity: 20 }]);
  for (const items of [
    [], null, "x",
    [{ packageId: "nope", quantity: 1 }],
    [{ packageId: "off", quantity: 1 }],
    [{ packageId: "p1", quantity: 1 }, { packageId: "p1", quantity: 2 }],
    [{ packageId: "p1", quantity: 0 }],
    [{ packageId: "p1", quantity: 10001 }],
    [{ packageId: "p1", quantity: 1.5 }],
    [{ packageId: "p2", quantity: 101 }],
    [{ packageId: "min", quantity: 9 }],
    [{ packageId: "min", quantity: 21 }],
    [{ quantity: 1 }],
    Array.from({ length: 11 }, (_, i) => ({ packageId: `p${i}`, quantity: 1 })),
  ]) {
    assert.throws(() => priceItems(items, a), (e) => e.statusCode === 400, JSON.stringify(items));
  }
});

test("legacy {type, quantity} resolves to the first enabled per_unit package of that kind", () => {
  const a = addons([bundle, { ...tiered, id: "z", sortOrder: 5 }, { ...tiered, id: "legacy-wristband", sortOrder: 9 }]);
  assert.equal(priceItems([{ type: "wristband", quantity: 1 }], a).items[0].packageId, "legacy-wristband");
  const b = addons([bundle, { ...tiered, id: "z", sortOrder: 5 }, { ...tiered, id: "y", sortOrder: 2 }]);
  assert.equal(priceItems([{ type: "wristband", quantity: 1 }], b).items[0].packageId, "y");
  assert.throws(() => priceItems([{ type: "gate_staff", quantity: 1 }], b), (e) => e.statusCode === 400);
  assert.throws(
    // The old-style line already means "y", so this lists it twice.
    () => priceItems([{ type: "wristband", quantity: 1 }, { packageId: "y", quantity: 1 }], b),
    (e) => e.statusCode === 400,
  );
});
