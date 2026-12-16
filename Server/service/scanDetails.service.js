// What gate staff are shown about a ticket: who it belongs to and what was paid.
import { ProfileModel } from "../models/profile.model.js";
import { UserModel } from "../models/user.model.js";
import { TicketModel } from "../models/ticket.model.js";

/** The buyer's name. Door sales are stored under the seller, so use the payer. */
export async function buyerName(order) {
  if (order.channel === "door") return order.payerName || "Door sale";
  const [profile, user] = await Promise.all([
    ProfileModel.findOne({ userId: order.userId }).select("fullName").lean(),
    UserModel.findById(order.userId).select("email").lean(),
  ]);
  return profile?.fullName || user?.email || "Unknown";
}

export async function ticketScanDetails(order, quantity = order.quantity) {
  const tierId = order.ticketId?._id ?? order.ticketId;
  const [buyer, tier] = await Promise.all([
    buyerName(order),
    TicketModel.findById(tierId).select("name").lean(),
  ]);
  return {
    buyer,
    // The whole order's amount, even when one person of a group is entering.
    amount: order.totalAmount ?? 0,
    orderQuantity: order.quantity,
    quantity,
    ticketName: tier?.name ?? order.ticketType ?? "Ticket",
    orderNo: order.orderNo,
  };
}
