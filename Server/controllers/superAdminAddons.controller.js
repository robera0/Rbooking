import catchAsync from "../errors/catchAsync.js";
import * as svc from "../service/superAdminAddons.service.js";
import { parsePagination } from "../utils/pagination.js";

const ok = (res, data, meta) =>
  res.status(200).json({ success: true, data, ...(meta ? { meta } : {}) });

export const updateSettings = catchAsync(async (req, res) =>
  ok(res, await svc.updateAddonSettings(req, req.body)),
);

export const listOrders = catchAsync(async (req, res) => {
  const paging = parsePagination(req.query);
  const { rows, meta } = await svc.listAddonOrders({
    status: req.query.status || undefined,
    search: req.query.search,
    ...paging,
  });
  return ok(res, rows, meta);
});

export const getOrder = catchAsync(async (req, res) =>
  ok(res, await svc.getAddonOrder(req.params.orderId)),
);

export const updateOrderStatus = catchAsync(async (req, res) =>
  ok(
    res,
    await svc.updateAddonOrderStatus(req, req.params.orderId, {
      status: req.body?.status,
      note: req.body?.note,
      reference: req.body?.reference,
    }),
  ),
);
