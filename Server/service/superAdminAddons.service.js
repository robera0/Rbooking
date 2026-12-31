import mongoose from "mongoose";
import AppError from "../errors/AppError.js";
import { Event } from "../models/events.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { AddonOrder, ADDON_STATUSES } from "../models/addonOrder.model.js";
import {
  PlatformSetting,
  getPlatformSetting,
} from "../models/platformSetting.model.js";
import { parseAddonSettings } from "../utils/addonPricing.js";
import { pageMeta, regexFor } from "../utils/pagination.js";
import { isReceiptUsed } from "./receiptUsage.service.js";
import { recordAudit } from "./audit.service.js";

const oid = (value, label) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return new mongoose.Types.ObjectId(String(value));
};

export async function updateAddonSettings(req, body) {
  const patch = parseAddonSettings(body);
  const before = (await getPlatformSetting()).addons;

  const $set = { updatedBy: req.user?.id || null };
  const { packages, ...groups } = patch;
  if (packages) {
    $set["addons.packages"] = packages;
    $set["addons.packagesSaved"] = true;
  }
  for (const [group, fields] of Object.entries(groups)) {
    for (const [field, value] of Object.entries(fields)) {
      $set[`addons.${group}.${field}`] = value;
    }
  }
  await PlatformSetting.findOneAndUpdate(
    { key: "platform" },
    { $set, $setOnInsert: { key: "platform" } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  const after = (await getPlatformSetting()).addons;

  await recordAudit({
    req,
    action: "settings.addons_update",
    entityType: "settings",
    entityId: "platform",
    message: "Add-on settings updated",
    before,
    after,
  });
  return after;
}

const shape = (order, event, organizer) => ({
  id: String(order._id),
  eventId: String(order.eventId),
  eventName: event?.name || "Deleted event",
  organizer: organizer
    ? {
        id: String(organizer._id),
        name:
          organizer.organizationName ||
          [organizer.firstName, organizer.lastName].filter(Boolean).join(" "),
        email: organizer.email || "",
        phone: organizer.phone || "",
      }
    : null,
  items: order.items,
  totalAmount: order.totalAmount,
  status: order.status,
  payTo: order.payTo,
  receiptUrl: order.receiptUrl || "",
  referenceId: order.referenceId || "",
  paidAt: order.paidAt,
  statusHistory: order.statusHistory,
  createdAt: order.createdAt,
});

export async function listAddonOrders({ status, search, page, limit, skip }) {
  const filter = {};
  if (status) {
    if (!ADDON_STATUSES.includes(status)) throw new AppError("Invalid status", 400);
    filter.status = status;
  }
  if (search && String(search).trim()) {
    const events = await Event.find({ name: regexFor(search) })
      .select("_id")
      .lean();
    filter.eventId = { $in: events.map((e) => e._id) };
  }
  const [total, orders] = await Promise.all([
    AddonOrder.countDocuments(filter),
    AddonOrder.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
  ]);
  const [events, organizers] = await Promise.all([
    Event.find({ _id: { $in: orders.map((o) => o.eventId) } })
      .select("name")
      .lean(),
    AdminProfile.find({ _id: { $in: orders.map((o) => o.adminId) } }).lean(),
  ]);
  const eventById = new Map(events.map((e) => [String(e._id), e]));
  const orgById = new Map(organizers.map((o) => [String(o._id), o]));
  return {
    rows: orders.map((o) =>
      shape(o, eventById.get(String(o.eventId)), orgById.get(String(o.adminId))),
    ),
    meta: pageMeta(total, page, limit),
  };
}

export async function getAddonOrder(orderId) {
  const order = await AddonOrder.findById(oid(orderId, "order id")).lean();
  if (!order) throw new AppError("Order not found", 404);
  const [event, organizer] = await Promise.all([
    Event.findById(order.eventId).select("name dates").lean(),
    AdminProfile.findById(order.adminId).lean(),
  ]);
  return shape(order, event, organizer);
}

const ALLOWED = {
  pending_payment: ["paid", "cancelled"],
  paid: ["in_progress", "cancelled"],
  in_progress: ["delivered"],
  delivered: [],
  cancelled: [],
};

export async function updateAddonOrderStatus(req, orderId, { status, note, reference } = {}) {
  const id = oid(orderId, "order id");
  if (!ADDON_STATUSES.includes(status)) throw new AppError("Invalid status", 400);
  const order = await AddonOrder.findById(id).lean();
  if (!order) throw new AppError("Order not found", 404);
  if (!ALLOWED[order.status].includes(status)) {
    throw new AppError(`An order that is ${order.status} cannot move to ${status}.`, 409);
  }

  const now = new Date();
  const $set = { status };
  if (status === "paid") {
    $set.paidAt = now;
    const ref = reference ? String(reference).trim() : "";
    if (ref) {
      if (await isReceiptUsed(ref)) {
        throw new AppError("That receipt reference is already used.", 409);
      }
      $set.referenceId = ref;
    }
  }
  const cleanNote = note ? String(note).trim().slice(0, 300) : "";
  let updated;
  try {
    updated = await AddonOrder.findOneAndUpdate(
      { _id: id, status: order.status },
      {
        $set,
        $push: {
          statusHistory: { status, at: now, by: req.user?.id || null, note: cleanNote },
        },
      },
      { new: true },
    ).lean();
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError("That receipt reference is already used.", 409);
    }
    throw error;
  }
  if (!updated) throw new AppError("The order changed; reload and try again.", 409);

  await recordAudit({
    req,
    action: "addon_order.status",
    entityType: "addon_order",
    entityId: String(id),
    message: `Add-on order ${order.status} -> ${status}`,
    metadata: { before: order.status, after: status, note: cleanNote, manual: status === "paid" },
  });
  return getAddonOrder(id);
}
