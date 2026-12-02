import {
  DoorSaleError,
  doorSaleOptions,
  sellAtDoor,
} from "../service/doorSale.service.js";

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
