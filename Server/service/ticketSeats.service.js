// Separate entry for orders with more than one ticket.
//
// The order's own QR is unchanged and still admits everyone at once. Each
// person can also get their own QR, which admits exactly one. A seat QR
// carries "ORD-xxxx.<seat>.<signature>" as its token, so it cannot be made up
// from an order number.
import crypto from "node:crypto";
import QRCode from "qrcode";
import { UserTicketModel } from "../models/userTicket.model.js";

const SEAT_TOKEN = /^([^.\s]+)\.(\d{1,3})\.([0-9a-f]{20})$/;

const sign = (orderNo, seat) => {
  const secret = process.env.ACCESS_TOKEN_SECRET;
  if (!secret) throw new Error("ACCESS_TOKEN_SECRET is not configured");
  return crypto
    .createHmac("sha256", secret)
    .update(`seat:${orderNo}:${seat}`)
    .digest("hex")
    .slice(0, 20);
};

export const makeSeatToken = (orderNo, seat) =>
  `${orderNo}.${seat}.${sign(orderNo, seat)}`;

/** { orderNo, seat } for a genuine seat token, otherwise null. */
export function parseSeatToken(token) {
  const match = typeof token === "string" ? token.trim().match(SEAT_TOKEN) : null;
  if (!match) return null;
  const [, orderNo, seatText, signature] = match;
  const seat = Number(seatText);
  const expected = Buffer.from(sign(orderNo, seat));
  if (!crypto.timingSafeEqual(expected, Buffer.from(signature))) return null;
  return { orderNo, seat };
}

export const enteredCount = (order) =>
  order.checked?.checkedIn && !order.seatCheckIns?.length
    ? order.quantity
    : (order.seatCheckIns?.length ?? 0);

/** The QR images for each person on an order. */
export async function seatQrs(order) {
  const used = new Set((order.seatCheckIns || []).map((s) => s.seat));
  return Promise.all(
    Array.from({ length: order.quantity }, async (_, index) => {
      const seat = index + 1;
      return {
        seat,
        used: Boolean(order.checked?.checkedIn) || used.has(seat),
        qrCode: await QRCode.toDataURL(
          JSON.stringify({
            userTicketId: order._id,
            token: makeSeatToken(order.orderNo, seat),
          }),
          { width: 600, margin: 2, color: { dark: "#000000", light: "#ffffff" } },
        ),
      };
    }),
  );
}

/**
 * Lets one person in. Returns { result: "ok" | "used" | "not_found" |
 * "not_valid", order }. Each seat can enter once, and not after the whole
 * order was already checked in with the group QR.
 */
export async function checkInSeat({ orderNo, seat }, scannerId) {
  const now = new Date();
  const updated = await UserTicketModel.findOneAndUpdate(
    {
      orderNo,
      status: "paid",
      isVerified: true,
      quantity: { $gte: seat },
      "checked.checkedIn": false,
      "seatCheckIns.seat": { $ne: seat },
    },
    { $push: { seatCheckIns: { seat, at: now, by: scannerId } } },
    { new: true },
  );

  if (!updated) {
    const order = await UserTicketModel.findOne({ orderNo });
    if (!order || seat < 1 || seat > order.quantity) {
      return { result: "not_found", order: null };
    }
    const used =
      order.checked?.checkedIn ||
      order.seatCheckIns?.some((s) => s.seat === seat);
    return { result: used ? "used" : "not_valid", order };
  }

  // The last person in completes the order, so reports count it as checked in.
  if (updated.seatCheckIns.length >= updated.quantity) {
    await UserTicketModel.updateOne(
      { _id: updated._id },
      {
        $set: {
          "checked.checkedIn": true,
          "checked.checkedInAt": now,
          "checked.checkedInBy": scannerId,
        },
      },
    );
    updated.checked.checkedIn = true;
    updated.checked.checkedInAt = now;
  }
  return { result: "ok", order: updated };
}
