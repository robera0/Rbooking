import { singleImage } from "../utils/imageUpload.js";
import express from "express";
import {
  getAdminProfile,
  deleteUsers,
  suspendUsers,
  deleteEvents,
  addUser,
  updateUser,
  getUsers,
} from "../controllers/admin.controller.js";
import {
  get_dashboard_stats,
  getTransactionLedger,
  get_transaction_by_id,
  get_revenue_history,
  getEvents,
  getSales,
} from "../controllers/analytics.controller.js";
import {
  upload,
  addEvent,
  createTickets,
  createInvitation,
  getInvitationDesign,
  saveInvitationDesign,
} from "../controllers/events.controller.js";
import {
  listMyReferrals,
  createMyReferral,
  getMyReferral,
  updateMyReferral,
} from "../controllers/referral.controller.js";
import {
  getDoorSaleOptions,
  createDoorSale,
} from "../controllers/doorSale.controller.js";
import { getFormResponses } from "../controllers/ticket.controller.js";
import { authenticateTokenMiddleware } from "../middlewares/authenticateToken.js";
import { requireRole } from "../middlewares/requireRole.js";
import { discardLeftoverUploads } from "../middlewares/discardLeftoverUploads.js";
import { eventSaveLimiter } from "../middlewares/eventSaveLimiter.js";

const adminOnly = requireRole("admin");
// The admin area is also opened by club owners (they see no events, so they
// get empty lists). Keep that working while still refusing everyone else.
const adminArea = requireRole("admin", "club_owner");
const adminRouter = express.Router();

// Answers to an event's registration form.
adminRouter.get(
  "/events/:eventId/responses",
  authenticateTokenMiddleware,
  adminOnly,
  getFormResponses,
);

// Selling tickets at the gate against a Telebirr receipt.
adminRouter.get("/door-sale/options", authenticateTokenMiddleware, adminOnly, getDoorSaleOptions);
adminRouter.post("/door-sale", authenticateTokenMiddleware, adminOnly, createDoorSale);

// Promoter referral codes and what each one sold.
adminRouter.get("/referrals", authenticateTokenMiddleware, adminOnly, listMyReferrals);
adminRouter.post("/referrals", authenticateTokenMiddleware, adminOnly, createMyReferral);
adminRouter.get("/referrals/:id", authenticateTokenMiddleware, adminOnly, getMyReferral);
adminRouter.patch("/referrals/:id", authenticateTokenMiddleware, adminOnly, updateMyReferral);

adminRouter.get("/admin_users", authenticateTokenMiddleware, getAdminProfile);
adminRouter.get("/users", authenticateTokenMiddleware, adminOnly, getUsers);
adminRouter.post("/users", authenticateTokenMiddleware, adminOnly, addUser);
adminRouter.put(
  "/users/:userId",
  authenticateTokenMiddleware,
  adminOnly,
  updateUser,
);
adminRouter.post(
  "/users/delete",
  authenticateTokenMiddleware,
  adminOnly,
  deleteUsers,
);
adminRouter.post(
  "/users/suspend",
  authenticateTokenMiddleware,
  adminOnly,
  suspendUsers,
);

adminRouter.delete(
  "/events/delete",
  authenticateTokenMiddleware,
  adminOnly,
  deleteEvents,
);
adminRouter.post(
  "/addEvents",
  authenticateTokenMiddleware,
  adminOnly,
  eventSaveLimiter,
  upload.array("pictures", 10),
  discardLeftoverUploads,
  addEvent,
);
adminRouter.post(
  "/events/:eventId/invitation",
  authenticateTokenMiddleware,
  adminOnly,
  createInvitation,
);
adminRouter.get(
  "/events/:eventId/invitation/design",
  authenticateTokenMiddleware,
  adminOnly,
  getInvitationDesign,
);
adminRouter.put(
  "/events/:eventId/invitation/design",
  authenticateTokenMiddleware,
  adminOnly,
  singleImage("backgroundImage"),
  saveInvitationDesign,
);
// eventRouter.js
adminRouter.post(
  "/events/:eventId/tickets",
  authenticateTokenMiddleware,
  adminOnly,
  createTickets,
);

// Analytics — every route here reads order or revenue data, so none of them
// may run without a session and an admin role.
adminRouter.get(
  "/analytics/dashboard",
  authenticateTokenMiddleware,
  adminOnly,
  get_dashboard_stats,
);
adminRouter.get(
  "/analytics/transactions",
  authenticateTokenMiddleware,
  adminArea,
  getTransactionLedger,
);
adminRouter.get(
  "/analytics/transactions/:id",
  authenticateTokenMiddleware,
  adminArea,
  get_transaction_by_id,
);
adminRouter.get(
  "/analytics/revenue",
  authenticateTokenMiddleware,
  adminOnly,
  get_revenue_history,
);
adminRouter.get(
  "/analytics/sales",
  authenticateTokenMiddleware,
  adminArea,
  getSales,
);
adminRouter.get("/events", authenticateTokenMiddleware, adminArea, getEvents);

export default adminRouter;
