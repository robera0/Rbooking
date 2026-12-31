import catchAsync from "../errors/catchAsync.js";
import * as actions from "../service/superAdminActions.service.js";
import * as support from "../service/support.service.js";
import { receiptAttemptsFor } from "../service/receiptAttempts.service.js";
import { checkOrderReceipt as checkReceipt } from "../service/manualPayment.service.js";

const ok = (res, data) => res.status(200).json({ success: true, data });

export const updateEventStatus = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.updateEventStatus(req, req.params.eventId, {
      status: req.body?.status,
      isFeatured: req.body?.isFeatured,
      note: req.body?.note,
    }),
  ),
);

export const deleteEvent = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.deleteEvent(req, req.params.eventId, {
      reason: req.body?.reason,
    }),
  ),
);

export const verifyOrganizer = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.verifyOrganizer(req, req.params.adminId, {
      verified: req.body?.verified,
      note: req.body?.note,
    }),
  ),
);

export const updateOrganizerStatus = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.updateOrganizerStatus(req, req.params.adminId, {
      status: req.body?.status,
    }),
  ),
);

export const updateOrganizerCommission = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.updateOrganizerCommission(req, req.params.adminId, {
      rate: req.body?.rate,
    }),
  ),
);

export const updateUser = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.updateUser(req, req.params.userId, {
      status: req.body?.status,
      role: req.body?.role,
    }),
  ),
);

export const deleteUser = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.deleteUser(req, req.params.userId, {
      reason: req.body?.reason,
    }),
  ),
);

export const refundOrder = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.refundOrder(req, req.params.orderId, {
      amount: req.body?.amount,
      reason: req.body?.reason,
      returnSeats: req.body?.returnSeats,
    }),
  ),
);

export const cancelOrder = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.cancelOrder(req, req.params.orderId, {
      reason: req.body?.reason,
    }),
  ),
);

export const markOrderPaid = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.markOrderPaid(req, req.params.orderId, {
      note: req.body?.note,
      reference: req.body?.reference,
    }),
  ),
);

export const checkOrderReceipt = catchAsync(async (req, res) =>
  ok(
    res,
    await checkReceipt(req, req.params.orderId, {
      receiptUrl: req.body?.receiptUrl,
    }),
  ),
);

export const receiptAttempts = catchAsync(async (req, res) => {
  const ids = String(req.query?.ids || "").split(",").filter(Boolean);
  return ok(res, await receiptAttemptsFor(ids));
});

export const checkInOrder = catchAsync(async (req, res) =>
  ok(res, await actions.checkInOrder(req, req.params.orderId)),
);

export const undoOrderCheckIn = catchAsync(async (req, res) =>
  ok(
    res,
    await actions.undoOrderCheckIn(req, req.params.orderId, {
      reason: req.body?.reason,
    }),
  ),
);

export const recordPayout = catchAsync(async (req, res) =>
  ok(res, await support.recordPayout(req, req.params.adminId, req.body ?? {})),
);
export const voidPayout = catchAsync(async (req, res) =>
  ok(res, await support.voidPayout(req, req.params.payoutId, req.body ?? {})),
);
export const updateContact = catchAsync(async (req, res) =>
  ok(res, await support.updateContact(req, req.params.userId, req.body ?? {})),
);
export const sendPasswordLink = catchAsync(async (req, res) =>
  ok(res, await support.sendPasswordLink(req, req.params.userId)),
);
export const signOutEverywhere = catchAsync(async (req, res) =>
  ok(res, await support.signOutEverywhere(req, req.params.userId)),
);
