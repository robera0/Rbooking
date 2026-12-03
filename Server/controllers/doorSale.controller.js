import {
  DoorSaleError,
  doorSaleOptions,
  sellAtDoor,
} from "../service/doorSale.service.js";
import { recordAudit } from "../service/audit.service.js";

const fail = (res, error) => {
  if (error instanceof DoorSaleError) {
    return res
      .status(error.status)
      .json({ success: false, code: error.code, message: error.message });
  }
  console.error("door sale error:", error.message);
  return res.status(500).json({ success: false, message: "Something went wrong" });
};

export const getDoorSaleOptions = async (req, res) => {
  try {
    res.json({ success: true, events: await doorSaleOptions(req.user.id) });
  } catch (error) {
    fail(res, error);
  }
};

export const createDoorSale = async (req, res) => {
  try {
    const sale = await sellAtDoor({
      staffUserId: req.user.id,
      ticketId: req.body?.ticketId,
      receiptInput: req.body?.receipt,
    });
    res.status(201).json({ success: true, sale });
  } catch (error) {
    fail(res, error);
  }
};

// Super admin versions: any organizer's event, and every sale is audited.
export const getSuperDoorSaleOptions = async (req, res) => {
  try {
    const events = await doorSaleOptions(req.user.id, { allEvents: true });
    res.json({ success: true, events });
  } catch (error) {
    fail(res, error);
  }
};

export const createSuperDoorSale = async (req, res) => {
  try {
    const sale = await sellAtDoor({
      staffUserId: req.user.id,
      ticketId: req.body?.ticketId,
      receiptInput: req.body?.receipt,
      allEvents: true,
    });
    await recordAudit({
      req,
      action: "order.door_sale",
      entityType: "order",
      entityId: sale.orderNo,
      message: `Door sale ${sale.orderNo}: ${sale.quantity} x ${sale.ticketName} for ${sale.eventName}`,
      metadata: { total: sale.total, receiptNo: sale.receiptNo },
    });
    res.status(201).json({ success: true, sale });
  } catch (error) {
    fail(res, error);
  }
};
