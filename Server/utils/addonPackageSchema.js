// Validates the package list the super admin saves. Returns clean copies;
// anything not listed here is dropped.
import crypto from "node:crypto";
import AppError from "../errors/AppError.js";
import {
  KINDS,
  MODES,
  MAX_PACKAGES,
  MAX_TIERS,
  MAX_MONEY,
  QUANTITY_CAP,
  quantityCap,
  round2,
} from "./addonPackages.js";

const MAX_BUNDLE_SIZE = 1000;
const ID = /^[\w-]{1,60}$/;

const fail = (message) => {
  throw new AppError(message, 400);
};

const text = (value, label, max, required = false) => {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") fail(`${label} must be text.`);
  const clean = value.trim().replace(/\s+/g, " ");
  if (required && !clean) fail(`${label} is required.`);
  if (clean.length > max) fail(`${label} must be ${max} characters or less.`);
  return clean;
};

const toNumber = (value) =>
  typeof value === "string" && value.trim() !== "" ? Number(value) : value;

const money = (value, label) => {
  const n = toNumber(value);
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > MAX_MONEY) {
    fail(`${label} must be a number from 0 to ${MAX_MONEY.toLocaleString("en-US")}.`);
  }
  return round2(n);
};

const whole = (value, label, min, max) => {
  const n = toNumber(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    fail(`${label} must be a whole number from ${min} to ${max}.`);
  }
  return n;
};

const parseTiers = (raw, label) => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(`${label}: discounts must be a list.`);
  if (raw.length > MAX_TIERS) fail(`${label}: at most ${MAX_TIERS} bulk discounts.`);
  const tiers = raw.map((tier) => ({
    minQuantity: whole(tier?.minQuantity, `${label}: discount quantity`, 2, QUANTITY_CAP.wristband),
    unitPrice: money(tier?.unitPrice, `${label}: discount price`),
  }));
  if (tiers.some((tier, i) => i > 0 && tier.minQuantity <= tiers[i - 1].minQuantity)) {
    fail(`${label}: discount quantities must go up, with no repeats.`);
  }
  return tiers;
};

const parsePricing = (raw, label) => {
  if (!MODES.includes(raw?.mode)) fail(`${label}: choose per unit or pack pricing.`);
  if (raw.mode === "bundle") {
    return {
      mode: "bundle",
      bundleQuantity: whole(raw.bundleQuantity, `${label}: pack size`, 1, MAX_BUNDLE_SIZE),
      bundlePrice: money(raw.bundlePrice, `${label}: pack price`),
    };
  }
  return {
    mode: "per_unit",
    unitPrice: money(raw.unitPrice, `${label}: price`),
    tiers: parseTiers(raw.tiers, label),
  };
};

const parsePackage = (raw, index) => {
  if (!raw || typeof raw !== "object") fail(`Package ${index + 1} is invalid.`);
  if (!KINDS.includes(raw.kind)) fail(`Package ${index + 1}: choose wristband or gate staff.`);
  const name = text(raw.name, `Package ${index + 1} name`, 60, true);
  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean") {
    fail(`${name}: enabled must be true or false.`);
  }
  if (raw.id && !(typeof raw.id === "string" && ID.test(raw.id))) {
    fail(`${name}: invalid id.`);
  }
  const pricing = parsePricing(raw.pricing, name);
  const cap = quantityCap(raw.kind, pricing.mode);
  const minQuantity = whole(raw.minQuantity ?? 1, `${name}: minimum order`, 1, cap);
  const maxQuantity = whole(raw.maxQuantity ?? cap, `${name}: maximum order`, 1, cap);
  if (maxQuantity < minQuantity) fail(`${name}: maximum order is below the minimum.`);
  return {
    id: raw.id || `pkg_${crypto.randomBytes(6).toString("hex")}`,
    kind: raw.kind,
    name,
    description: text(raw.description, `${name}: description`, 200),
    badge: text(raw.badge, `${name}: badge`, 24),
    enabled: raw.enabled !== false,
    sortOrder: index,
    pricing,
    minQuantity,
    maxQuantity,
  };
};

export function parsePackages(input) {
  if (!Array.isArray(input)) fail("Packages must be a list.");
  if (input.length > MAX_PACKAGES) fail(`You can have at most ${MAX_PACKAGES} packages.`);
  const packages = input.map(parsePackage);
  if (new Set(packages.map((p) => p.id)).size !== packages.length) {
    fail("Two packages have the same id.");
  }
  return packages;
}
