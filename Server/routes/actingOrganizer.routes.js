// /api/auth/super_admin/organizers/:adminId/act/… mirrors the organizer's API.
import express from "express";
import { authenticateTokenMiddleware } from "../middlewares/authenticateToken.js";
import { requireRole } from "../middlewares/requireRole.js";
import { actAsOrganizer } from "../middlewares/actAsOrganizer.js";
import adminRouter from "./admin.routes.js";
import addonRouter from "./addon.routes.js";
import adminSettingsRouter from "./adminSettings.routes.js";
import userProfilesRouter from "./profile.routes.js";
import eventRouter from "./event.routes.js";
import { editableEvent } from "../controllers/editableEvent.controller.js";

const actingRouter = express.Router({ mergeParams: true });

actingRouter.use(
  "/organizers/:adminId/act",
  authenticateTokenMiddleware,
  requireRole("super_admin"),
  actAsOrganizer,
  express.Router().get("/events/:eventId/editable", editableEvent),
  adminRouter,
  addonRouter,
  adminSettingsRouter,
  userProfilesRouter,
  eventRouter,
);

export default actingRouter;
