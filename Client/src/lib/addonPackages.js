// Mirrors Server/utils/addonPackages.js so the total shown while ordering is
// the total the server charges. The server's figure is the one that counts.
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const KIND_TITLES = { wristband: "Wristbands", gate_staff: "Gate staff" };
const UNIT_WORDS = { wristband: ["wristband", "wristbands"], gate_staff: ["person", "people"] };

export const unitWords = (kind, n) => (UNIT_WORDS[kind] || ["item", "items"])[n === 1 ? 0 : 1];

export function priceLine({ pricing }, quantity) {
  if (pricing.mode === "bundle") {
    return {
      units: quantity * pricing.bundleQuantity,
      unitPrice: pricing.bundlePrice,
      subtotal: round2(pricing.bundlePrice * quantity),
    };
  }
  // The largest bulk discount reached applies to every unit.
  const unitPrice = (pricing.tiers || []).reduce(
    (price, tier) => (quantity >= tier.minQuantity ? tier.unitPrice : price),
    pricing.unitPrice,
  );
  return { units: quantity, unitPrice, subtotal: round2(unitPrice * quantity) };
}

// The order form's state: typed quantities by package id.
export function buildOrder(packages, typed) {
  const lines = [];
  let invalid = false;
  for (const pkg of packages) {
    const raw = String(typed[pkg.id] ?? "").trim();
    if (!raw || Number(raw) === 0) continue;
    const quantity = Number(raw);
    if (!Number.isInteger(quantity) || quantity < pkg.minQuantity || quantity > pkg.maxQuantity) {
      invalid = true;
      continue;
    }
    lines.push({ pkg, quantity, ...priceLine(pkg, quantity) });
  }
  return {
    lines,
    invalid,
    total: round2(lines.reduce((sum, line) => sum + line.subtotal, 0)),
    items: lines.map((line) => ({ packageId: line.pkg.id, quantity: line.quantity })),
  };
}

// One line of a past order. Orders made before packages have no name.
export function itemLabel(item) {
  const name = item.packageName || KIND_TITLES[item.type] || "Extra";
  const pack =
    item.pricingMode === "bundle" ? ` (${item.units} ${unitWords(item.type, item.units)})` : "";
  return `${name} x ${item.quantity}${pack}`;
}
