import { ReservationModel } from "../models/reservation.model.js";
// Lets a super admin look at a buyer's payment receipt next to the order it
// is meant to pay for, before approving the order by hand.
import mongoose from "mongoose";
import { UserTicketModel } from "../models/userTicket.model.js";
import { AddonOrder } from "../models/addonOrder.model.js";
import verifyReceipt from "./verifyRecipt.service.js";
import { getExpectedReceiver, nameMatchesAny } from "./receiver.service.js";
import { cleanReceiptUrl } from "../utils/receiptUrl.js";
import { cbeLink } from "../utils/cbeReceipt.js";
import { getLimits } from "./platformLimits.service.js";
import { amountPaidMatches, parseAmount } from "../utils/amount.js";
import AppError from "../errors/AppError.js";

export async function checkOrderReceipt(
  req,
  orderId,
  { receiptUrl, lookup = verifyReceipt } = {},
) {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new AppError("Invalid order id", 400);
  }
  if (cbeLink(receiptUrl)) {
    throw new AppError(
      "Only Telebirr receipt links can be checked here. For a CBE payment, check the bank statement and approve with the transaction reference.",
      400,
    );
  }
  const url = cleanReceiptUrl(receiptUrl);
  if (!url) throw new AppError("Paste the receipt link first.", 400);

  const order = await UserTicketModel.findById(orderId)
    .populate({ path: "ticketId" })
    .lean();
  if (!order) throw new AppError("Order not found", 404);

  const found = await lookup(url);
  if (!found || found.error || !found.receipt) {
    throw new AppError(
      found?.error || "Telebirr could not find that receipt.",
      422,
    );
  }
  const receipt = found.receipt;

  const expected = await getExpectedReceiver(order, "Telebirr");
  const receiverNames = expected.receiverNames || [];

  const referenceId = receipt.receiptNo ? String(receipt.receiptNo) : "";
  const usedTable = referenceId
    ? await ReservationModel.findOne({ referenceId }).select("reservationNo").lean()
    : null;
  const [usedTicket, usedAddon] = referenceId
    ? await Promise.all([
        UserTicketModel.findOne({ referenceId, _id: { $ne: order._id } })
          .select("orderNo")
          .lean(),
        AddonOrder.findOne({ referenceId }).select("orderNo").lean(),
      ])
    : [null, null];
  const used = usedTicket || usedAddon || (usedTable && { orderNo: usedTable.reservationNo });

  return {
    order: {
      id: String(order._id),
      orderNo: order.orderNo,
      status: order.status,
      expiresAt: order.expiresAt || null,
      quantity: order.quantity,
      expectedAmount: order.totalAmount,
    },
    receipt: {
      receiptNo: referenceId,
      status: receipt.transactionStatus || "",
      amount: parseAmount(receipt.settledAmount),
      receiver: receipt.creditedPartyName || "",
      expectedReceivers: receiverNames,
    },
    checks: {
      completed: receipt.transactionStatus === "Completed",
      amountMatches: amountPaidMatches(receipt.settledAmount, order.totalAmount, (await getLimits()).overpayBirr),
      receiverMatches: nameMatchesAny(receipt.creditedPartyName, receiverNames),
      alreadyUsed: Boolean(used),
      usedByOrderNo: used?.orderNo || null,
    },
  };
}
