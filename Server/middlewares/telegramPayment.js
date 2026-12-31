// Applies the `telegramPayment` setting to requests from the mini app. The
// website is not affected.
import mongoose from "mongoose";
import { TicketModel } from "../models/ticket.model.js";
import { getTelegramPayment } from "../service/telegramPayment.service.js";

const PAY_ON_SITE = "Payment for this ticket is made on paysso.et.";

const isPaidTier = async (tierId) =>
  mongoose.isValidObjectId(tierId) && Boolean(await TicketModel.exists({ _id: tierId, price: { $gt: 0 } }));

const rule = (refused) => async (req, res, next) => {
  if (!req.user?.telegram) return next();
  try {
    if (await refused(await getTelegramPayment(), req)) return res.status(403).json({ message: PAY_ON_SITE });
  } catch (error) {
    return next(error);
  }
  return next();
};

// "website" still holds seats in Telegram; "off" sells nothing paid there.
export const telegramPurchaseRule = rule(async (mode, req) => mode === "off" && (await isPaidTier(req.params.ticketId)));
export const telegramVerifyRule = rule(async (mode) => mode !== "in_app");
