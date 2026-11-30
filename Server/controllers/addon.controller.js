import catchAsync from "../errors/catchAsync.js";
import * as addons from "../service/addonOrder.service.js";

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

export const config = catchAsync(async (req, res) => ok(res, await addons.getAddonConfig()));

export const create = catchAsync(async (req, res) =>
  ok(res, await addons.createAddonOrder(req.user.id, req.params.eventId, req.body), 201),
);

export const list = catchAsync(async (req, res) =>
  ok(res, await addons.listMyOrders(req.user.id, { eventId: req.query.eventId })),
);

export const get = catchAsync(async (req, res) =>
  ok(res, await addons.getMyOrder(req.user.id, req.params.orderId)),
);

export const verify = catchAsync(async (req, res) =>
  ok(res, await addons.verifyAddonOrder(req, req.params.orderId, req.body)),
);

export const cancel = catchAsync(async (req, res) =>
  ok(res, await addons.cancelMyOrder(req.user.id, req.params.orderId)),
);
