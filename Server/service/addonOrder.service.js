import mongoose from "mongoose";
import AppError from "../errors/AppError.js";
import { Event } from "../models/events.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { AddonOrder } from "../models/addonOrder.model.js";
import { notificationModel } from "../models/notification.model.js";
import { getPlatformSetting } from "../models/platformSetting.model.js";
import {
  adminOwnsEvent,
  getAdminIdentities,
} from "../utils/adminOwnership.js";
import { paymentConfigured, priceItems } from "../utils/addonPricing.js";
import { KINDS, QUANTITY_CAP, packageForLegacyType } from "../utils/addonPackages.js";
import { cleanReceiptUrl } from "../utils/receiptUrl.js";
import { getLimits } from "./platformLimits.service.js";
import { amountPaidMatches } from "../utils/amount.js";
import { nameMatchesAny, wrongReceiverMessage } from "./receiver.service.js";
import verifyReceipt from "./verifyRecipt.service.js";
import { isReceiptUsed } from "./receiptUsage.service.js";
import { recordAudit } from "./audit.service.js";

const oid = (value, label) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return new mongoose.Types.ObjectId(String(value));
};

// Pages loaded before packages existed show one price per kind.
const legacyExtra = (type, packages, payReady) => {
  const pkg = packageForLegacyType(type, packages);
  return {
    type,
    enabled: Boolean(pkg),
    available: Boolean(pkg) && payReady,
    unitPrice: pkg?.pricing.unitPrice ?? 0,
    unit: type === "wristband" ? "per wristband" : "per person per event",
    min: pkg?.minQuantity ?? 1,
    max: pkg?.maxQuantity ?? QUANTITY_CAP[type],
  };
};

// What the organizer may order right now. Nothing is available until the
// super admin has set where payments go.
export async function getAddonConfig() {
  const { addons } = await getPlatformSetting();
  const payReady = paymentConfigured(addons);
  const packages = addons.packages
    .filter((p) => p.enabled)
    .map(({ sortOrder, enabled, ...p }) => ({ ...p, available: payReady }));
  return {
    currency: "ETB",
    anyAvailable: payReady && packages.length > 0,
    packages,
    extras: KINDS.map((type) => legacyExtra(type, addons.packages, payReady)),
    payment: payReady
      ? {
          telebirrPhone: addons.payment.telebirrPhone,
          receiverName: addons.payment.receiverName,
        }
      : null,
  };
}

const eventEnded = (event) => {
  // Postponed with no new date yet: the stored start is the old date.
  if (event.dates?.dateTbd === true) return false;
  const end = event.dates?.end?.dateTime || event.dates?.start?.dateTime;
  return Boolean(end) && new Date(end).getTime() < Date.now();
};

export async function createAddonOrder(userId, eventId, body) {
  const id = oid(eventId, "event id");
  const event = await Event.findById(id).lean();
  if (!event || event.deletedAt) throw new AppError("Event not found", 404);
  if (!(await adminOwnsEvent(userId, event))) {
    throw new AppError("You can only order extras for your own events.", 403);
  }
  if (["cancelled", "archived"].includes(event.status) || eventEnded(event)) {
    throw new AppError("This event has ended or is no longer active.", 400);
  }

  const { addons } = await getPlatformSetting();
  if (!paymentConfigured(addons)) {
    throw new AppError("Extras are not available right now.", 400);
  }
  const { items, totalAmount } = priceItems(body?.items, addons);
  if (totalAmount <= 0) {
    throw new AppError("Extras are not priced yet. Try again later.", 400);
  }

  const order = await AddonOrder.create({
    eventId: event._id,
    adminId: event.adminId,
    items,
    totalAmount,
    payTo: {
      telebirrPhone: addons.payment.telebirrPhone,
      receiverName: addons.payment.receiverName,
    },
    statusHistory: [{ status: "pending_payment", at: new Date(), by: userId }],
  });
  return order.toObject();
}

async function ownedOrder(userId, orderId) {
  const order = await AddonOrder.findById(oid(orderId, "order id")).lean();
  if (!order) throw new AppError("Order not found", 404);
  const ids = await getAdminIdentities(userId);
  if (!ids.includes(String(order.adminId))) {
    throw new AppError("Order not found", 404);
  }
  return order;
}

export async function listMyOrders(userId, { eventId } = {}) {
  const ids = (await getAdminIdentities(userId)).map(
    (i) => new mongoose.Types.ObjectId(i),
  );
  const filter = { adminId: { $in: ids } };
  if (eventId) filter.eventId = oid(eventId, "event id");
  return AddonOrder.find(filter).sort({ createdAt: -1 }).limit(200).lean();
}

export const getMyOrder = ownedOrder;

export async function cancelMyOrder(userId, orderId) {
  const order = await ownedOrder(userId, orderId);
  const updated = await AddonOrder.findOneAndUpdate(
    { _id: order._id, status: "pending_payment" },
    {
      $set: { status: "cancelled" },
      $push: { statusHistory: { status: "cancelled", at: new Date(), by: userId } },
    },
    { new: true },
  ).lean();
  if (!updated) {
    throw new AppError("Only an order that is waiting for payment can be cancelled.", 409);
  }
  return updated;
}

async function notifyOrganizer(order, title, message) {
  try {
    const profile =
      (await AdminProfile.findById(order.adminId).lean()) ||
      (await AdminProfile.findOne({ userId: order.adminId }).lean());
    if (!profile?.userId) return;
    await notificationModel.findOneAndUpdate(
      { userId: profile.userId },
      {
        $push: {
          notifications: {
            $each: [{ title, type: "payment", message }],
            $position: 0,
          },
        },
      },
      { upsert: true, new: true, runValidators: true },
    );
  } catch (error) {
    console.error("[addons] notification failed:", error.message);
  }
}

export async function verifyAddonOrder(req, orderId, body) {
  const userId = req.user.id;
  const order = await ownedOrder(userId, orderId);
  if (order.status !== "pending_payment") {
    throw new AppError(
      order.status === "cancelled"
        ? "This order was cancelled."
        : "This order is already paid.",
      400,
    );
  }

  const receiptUrl = cleanReceiptUrl(body?.receiptUrl);
  if (!receiptUrl) {
    throw new AppError(
      "That doesn't look like a receipt link. Paste the link from your Telebirr payment message.",
      400,
    );
  }

  const lookup = await verifyReceipt(receiptUrl);
  if (!lookup || lookup.error || !lookup.receipt) {
    throw new AppError(
      lookup?.error || "Receipt verification failed or invalid URL",
      400,
    );
  }
  const receipt = lookup.receipt;
  if (receipt.transactionStatus !== "Completed") {
    throw new AppError("Transaction is not completed", 400);
  }
  if (!nameMatchesAny(receipt.creditedPartyName, [order.payTo.receiverName])) {
    throw new AppError(wrongReceiverMessage(receipt.creditedPartyName, [order.payTo.receiverName]), 400);
  }
  if (!amountPaidMatches(receipt.settledAmount, order.totalAmount, (await getLimits()).overpayBirr)) {
    throw new AppError(
      `Invalid amount. Expected ${order.totalAmount}, but receipt shows ${receipt.settledAmount}`,
      400,
    );
  }
  if (!receipt.receiptNo) {
    throw new AppError("Receipt number is missing from receipt data", 400);
  }
  if (await isReceiptUsed(receipt.receiptNo)) {
    throw new AppError("This receipt has already been used.", 400);
  }

  const now = new Date();
  let updated;
  try {
    updated = await AddonOrder.findOneAndUpdate(
      { _id: order._id, status: "pending_payment" },
      {
        $set: {
          status: "paid",
          paidAt: now,
          receiptUrl,
          referenceId: receipt.receiptNo,
        },
        $push: { statusHistory: { status: "paid", at: now, by: userId } },
      },
      { new: true },
    ).lean();
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError("This receipt has already been used.", 400);
    }
    throw error;
  }
  if (!updated) throw new AppError("This order is no longer waiting for payment.", 409);

  await recordAudit({
    req,
    action: "addon_order.paid",
    entityType: "addon_order",
    entityId: String(updated._id),
    message: `Add-on order paid by receipt ${receipt.receiptNo}`,
    metadata: { amount: updated.totalAmount, receiptNo: receipt.receiptNo },
  });
  await notifyOrganizer(
    updated,
    "Extras payment received",
    `We received your payment of ${updated.totalAmount} ETB for your event extras.`,
  );
  return updated;
}
