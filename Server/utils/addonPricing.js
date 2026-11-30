import AppError from "../errors/AppError.js";

export const QUANTITY_LIMITS = {
  wristband: { min: 1, max: 10000 },
  gate_staff: { min: 1, max: 100 },
};

const SETTING_KEY = { wristband: "wristband", gate_staff: "gateStaff" };
const PRICE_FIELD = { wristband: "pricePerUnit", gate_staff: "pricePerPerson" };

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function unitPriceFor(type, addons) {
  return Number(addons?.[SETTING_KEY[type]]?.[PRICE_FIELD[type]]) || 0;
}

export function isTypeEnabled(type, addons) {
  return Boolean(addons?.[SETTING_KEY[type]]?.enabled);
}

// Builds priced order lines from the client's {type, quantity} list. Prices
// always come from the platform settings, never from the request.
export function priceItems(rawItems, addons) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError("Choose at least one extra to order.", 400);
  }
  const seen = new Set();
  const items = rawItems.map((raw) => {
    const type = raw?.type;
    const limits = QUANTITY_LIMITS[type];
    if (!limits) throw new AppError(`Unknown extra "${type}".`, 400);
    if (seen.has(type)) throw new AppError(`Extra "${type}" is listed twice.`, 400);
    seen.add(type);
    if (!isTypeEnabled(type, addons)) {
      throw new AppError(`"${type}" is not available right now.`, 400);
    }
    const quantity = raw.quantity;
    if (!Number.isInteger(quantity) || quantity < limits.min || quantity > limits.max) {
      throw new AppError(
        `Quantity for "${type}" must be a whole number from ${limits.min} to ${limits.max}.`,
        400,
      );
    }
    const unitPrice = unitPriceFor(type, addons);
    return { type, quantity, unitPrice, subtotal: round2(unitPrice * quantity) };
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
