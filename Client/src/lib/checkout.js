import { tx } from "../i18n/index.js";
// Pure rules behind the ticket picker and the pay-and-verify screen.

export const MAX_FREE_QUANTITY = 4;

export const isTierSoldOut = (tier) => (tier?.availableQuantity ?? 0) <= 0;

export const maxQuantity = (tier) => {
  const left = Math.max(1, tier?.availableQuantity ?? 1);
  return Number(tier?.price) === 0 ? Math.min(left, tier?.freeMax ?? MAX_FREE_QUANTITY) : left;
};

export const clampQuantity = (value, tier) =>
  Math.min(maxQuantity(tier), Math.max(1, parseInt(value, 10) || 1));

const providerOf = (method) => method?.provider || "Telebirr";

// Accounts switched off in Payment Settings are not offered, and CBE only
// when the server is able to check CBE receipts.
export const usablePaymentMethods = (methods, cbeEnabled) =>
  (methods || []).filter(
    (m) => m.isActive !== false && (providerOf(m) !== "CBE" || cbeEnabled),
  );

export const banksOf = (methods) => [...new Set(methods.map(providerOf))];

export const methodsFor = (methods, bank) =>
  methods.filter((m) => providerOf(m) === bank);

export const receiverLabel = (method) => {
  const name = method?.receiverName?.trim() || "";
  return providerOf(method) === "CBE" ? name : name.split(/\s+/)[0] || "";
};

const pad = (n) => String(n).padStart(2, "0");

export const timeLeft = (expiresAt, now = Date.now()) => {
  const deadline = Date.parse(expiresAt);
  if (Number.isNaN(deadline)) return null;
  const seconds = Math.max(0, Math.floor((deadline - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const clock = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  return {
    expired: deadline <= now,
    label: hours > 0 ? `${hours}:${clock}` : clock,
  };
};

// The buyer's ticket list is the source of truth when the verify page is
// opened later from "Tickets".
export const findOrder = (tickets, orderId) => {
  const order = (tickets || []).find((t) => t?._id === orderId);
  if (!order) return null;
  const event = order.ticketId?.eventId;
  return {
    totalAmount: order.totalAmount,
    quantity: order.quantity,
    expiresAt: order.expiresAt,
    tierName: order.ticketId?.name,
    eventId: event?._id,
    eventName: event?.name,
  };
};

export const formatBirr = (amount) =>
  Number(amount) === 0
    ? tx("Free")
    : tx("{price} Birr", { price: Number(amount).toLocaleString("en-US") });
