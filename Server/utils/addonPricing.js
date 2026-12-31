import AppError from "../errors/AppError.js";

import {
  MAX_LINES_PER_ORDER,
  priceLine,
  resolvePackages,
  packageForLegacyType,
  round2,
} from "./addonPackages.js";
import { parsePackages } from "./addonPackageSchema.js";

const LABELS = { wristband: "wristbands", gate_staff: "gate staff" };

// The package a requested line means. Pages loaded before packages existed
// still send {type, quantity}.
function packageFor(raw, packages) {
  if (raw?.packageId !== undefined) {
    const found = packages.find((p) => p.id === raw.packageId);
    if (!found || !found.enabled) {
      throw new AppError("That package is no longer available. Reload the page.", 400);
    }
    return found;
  }
  const legacy = packageForLegacyType(raw?.type, packages);
  if (!legacy) {
    const label = LABELS[raw?.type] || "that extra";
    throw new AppError(`Ordering ${label} is not available right now. Reload the page.`, 400);
  }
  return legacy;
}

// Builds priced order lines from the client's {packageId, quantity} list.
// Prices always come from the platform settings, never from the request.
export function priceItems(rawItems, addons) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError("Choose at least one extra to order.", 400);
  }
  if (rawItems.length > MAX_LINES_PER_ORDER) {
    throw new AppError(`An order can have at most ${MAX_LINES_PER_ORDER} lines.`, 400);
  }
  const packages = resolvePackages(addons);
  const seen = new Set();
  const items = rawItems.map((raw) => {
    const pkg = packageFor(raw, packages);
    if (seen.has(pkg.id)) throw new AppError(`"${pkg.name}" is listed twice.`, 400);
    seen.add(pkg.id);
    const { quantity } = raw;
    if (!Number.isInteger(quantity) || quantity < pkg.minQuantity || quantity > pkg.maxQuantity) {
      throw new AppError(
        `Quantity for "${pkg.name}" must be a whole number from ${pkg.minQuantity} to ${pkg.maxQuantity}.`,
        400,
      );
    }
    const { units, unitPrice, subtotal } = priceLine(pkg, quantity);
    return {
      type: pkg.kind,
      packageId: pkg.id,
      packageName: pkg.name,
      pricingMode: pkg.pricing.mode,
      quantity,
      units,
      unitPrice,
      subtotal,
    };
  });
  const totalAmount = round2(items.reduce((sum, i) => sum + i.subtotal, 0));
  return { items, totalAmount };
}

const PHONE = /^(?:\+2519|\+2517|09|07)\d{8}$/;

const money = (value, label) => {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 10_000_000) {
    throw new AppError(`${label} must be a number of 0 or more.`, 400);
  }
  return round2(n);
};

// Validates a partial settings update; returns only the fields to change.
export function parseAddonSettings(body = {}) {
  const patch = {};
  const setGroup = (key, enabledLabel, priceField, priceLabel) => {
    const input = body?.[key];
    if (input === undefined) return;
    if (!input || typeof input !== "object") {
      throw new AppError(`${key} must be an object.`, 400);
    }
    const group = {};
    if (input.enabled !== undefined) {
      if (typeof input.enabled !== "boolean") {
        throw new AppError(`${enabledLabel} must be true or false.`, 400);
      }
      group.enabled = input.enabled;
    }
    if (input[priceField] !== undefined) {
      group[priceField] = money(input[priceField], priceLabel);
    }
    patch[key] = group;
  };
  setGroup("wristband", "wristband.enabled", "pricePerUnit", "Wristband price");
  setGroup("gateStaff", "gateStaff.enabled", "pricePerPerson", "Gate staff price");
  if (body?.packages !== undefined) patch.packages = parsePackages(body.packages);

  if (body?.payment !== undefined) {
    const p = body.payment;
    if (!p || typeof p !== "object") throw new AppError("payment must be an object.", 400);
    const payment = {};
    if (p.telebirrPhone !== undefined) {
      const phone = String(p.telebirrPhone).replace(/[\s-]/g, "");
      if (phone && !PHONE.test(phone)) {
        throw new AppError(
          "Telebirr phone must look like 09xxxxxxxx, 07xxxxxxxx or +2519xxxxxxxx.",
          400,
        );
      }
      payment.telebirrPhone = phone;
    }
    if (p.receiverName !== undefined) {
      const name = String(p.receiverName).trim().replace(/\s+/g, " ");
      if (name.length > 100) throw new AppError("Receiver name is too long.", 400);
      payment.receiverName = name;
    }
    patch.payment = payment;
  }
  if (Object.keys(patch).length === 0) {
    throw new AppError("Nothing to update.", 400);
  }
  return patch;
}

export const paymentConfigured = (addons) =>
  Boolean(addons?.payment?.telebirrPhone && addons?.payment?.receiverName);
