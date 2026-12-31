// Pure add-on package logic: no I/O, no framework imports. The client keeps a
// mirror of priceLine / priceSummary (Client/src/lib/addonPackages.js) so the
// live total preview matches what the server charges.

export const KINDS = ["wristband", "gate_staff"];
export const MODES = ["per_unit", "bundle"];
export const MAX_PACKAGES = 30;
export const MAX_TIERS = 6;
export const MAX_LINES_PER_ORDER = 10;
export const MAX_MONEY = 10_000_000;
export const QUANTITY_CAP = { wristband: 10000, gate_staff: 100, bundle: 100 };
export const LEGACY_IDS = { wristband: "legacy-wristband", gate_staff: "legacy-gate-staff" };

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const quantityCap = (kind, mode) =>
  mode === "bundle" ? QUANTITY_CAP.bundle : QUANTITY_CAP[kind];

// Volume tiers: the tier with the largest minQuantity <= quantity applies to
// every unit; below the first tier the base price applies.
export function effectiveUnitPrice(pricing, quantity) {
  if (pricing.mode === "bundle") return pricing.bundlePrice;
  const tiers = pricing.tiers || [];
  let price = pricing.unitPrice;
  for (const tier of tiers) {
    if (quantity >= tier.minQuantity) price = tier.unitPrice;
  }
  return price;
}

export function priceLine(pkg, quantity) {
  const { pricing } = pkg;
  const unitPrice = effectiveUnitPrice(pricing, quantity);
  const units = pricing.mode === "bundle" ? quantity * pricing.bundleQuantity : quantity;
  return { quantity, units, unitPrice, subtotal: round2(unitPrice * quantity) };
}

export function unitLabelFor(pkg) {
  if (pkg.pricing?.mode === "bundle") return "per bundle";
  return pkg.kind === "wristband" ? "per wristband" : "per person per event";
}

const fmt = (n) => `ETB ${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export function priceSummary(pkg) {
  const { pricing } = pkg;
  if (pricing.mode === "bundle") {
    return `${pricing.bundleQuantity} for ${fmt(pricing.bundlePrice)}`;
  }
  const parts = [`${fmt(pricing.unitPrice)} each`];
  for (const t of pricing.tiers || []) parts.push(`${fmt(t.unitPrice)} from ${t.minQuantity}`);
  return parts.join(", ");
}

export const presentPackage = (pkg) => ({
  ...pkg,
  unitLabel: unitLabelFor(pkg),
  priceSummary: priceSummary(pkg),
});

const legacyPackage = (kind, name, group, priceField, sortOrder) => {
  const price = Number(group?.[priceField]) || 0;
  const enabled = Boolean(group?.enabled);
  if (!enabled && price <= 0) return null;
  return {
    id: LEGACY_IDS[kind],
    kind,
    name,
    description: "",
    badge: "",
    enabled,
    sortOrder,
    pricing: { mode: "per_unit", unitPrice: price, tiers: [] },
    minQuantity: 1,
    maxQuantity: QUANTITY_CAP[kind],
  };
}

// Default packages built from the old two-price settings.
export function legacyPackages(addons) {
  return [
    legacyPackage("wristband", "Wristband", addons?.wristband, "pricePerUnit", 0),
    legacyPackage("gate_staff", "Gate staff", addons?.gateStaff, "pricePerPerson", 1),
  ].filter(Boolean);
}

export const sortPackages = (list) =>
  list
    .map((pkg, index) => ({ pkg, index }))
    .sort((a, b) => (a.pkg.sortOrder ?? 0) - (b.pkg.sortOrder ?? 0) || a.index - b.index)
    .map(({ pkg }) => pkg);

// Source of truth: saved packages, else packages synthesized from legacy prices.
export function resolvePackages(addons) {
  const saved = Array.isArray(addons?.packages) ? addons.packages : [];
  if (addons?.packagesSaved || saved.length > 0) return sortPackages(saved);
  return legacyPackages(addons);
}

// For old clients that post {type, quantity}: prefer the legacy package, then
// the first enabled per_unit package of that kind.
export function packageForLegacyType(type, packages) {
  const candidates = packages.filter(
    (p) => p.kind === type && p.enabled && p.pricing.mode === "per_unit",
  );
  return candidates.find((p) => p.id === LEGACY_IDS[type]) || candidates[0] || null;
}
