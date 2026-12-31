// The signed-in person's own account in the phone app.
import catchAsync from "../errors/catchAsync.js";
import { appSettings, describeMe, updateMe } from "../service/appAccount.service.js";
import { deleteOwnAccount } from "../service/appAccountDelete.service.js";

// GET /api/app/me
export const appGetMe = catchAsync(async (req, res) => {
  const me = await describeMe(req.user.id, req.user.app.slot);
  res.json({ success: true, me, ...appSettings() });
});

// PATCH /api/app/me
export const appUpdateMe = catchAsync(async (req, res) => {
  res.json({ success: true, me: await updateMe(req) });
});

// DELETE /api/app/me
export const appDeleteMe = catchAsync(async (req, res) => {
  const refused = await deleteOwnAccount(req.user, req.body ?? {});
  if (!refused) return res.json({ success: true });
  const { status, ...answer } = refused;
  return res.status(status).json({ success: false, ...answer });
});
