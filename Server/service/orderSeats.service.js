// Keeps ticket stock right when an order's status changes by hand.
import { TicketModel } from "../models/ticket.model.js";

const HOLDS_SEATS = new Set(["pending", "paid"]);

/**
 * "release" when the order stops holding seats, "reserve" when it takes them
 * again, otherwise null. People who already got in keep their seat counted.
 */
export function seatChange(order, nextStatus) {
  const had = HOLDS_SEATS.has(order.status);
  const will = HOLDS_SEATS.has(nextStatus);
  if (had === will) return null;
  const entered = order.checked?.checkedIn || order.seatCheckIns?.length > 0;
  if (had && entered) return null;
  return had ? "release" : "reserve";
}

/** Takes seats back; false when the tier does not have enough left. */
export async function reserveSeats(tierId, quantity) {
  const taken = await TicketModel.findOneAndUpdate(
    { _id: tierId, availableQuantity: { $gte: quantity } },
    { $inc: { availableQuantity: -quantity } },
  );
  return Boolean(taken);
}

/** Puts seats back on sale, never above the tier's total. */
export async function releaseSeats(tierId, quantity) {
  await TicketModel.updateOne({ _id: tierId }, [
    {
      $set: {
        availableQuantity: {
          $min: [
            { $add: ["$availableQuantity", quantity] },
            { $ifNull: ["$totalQuantity", { $add: ["$availableQuantity", quantity] }] },
          ],
        },
      },
    },
  ], { updatePipeline: true });
}
