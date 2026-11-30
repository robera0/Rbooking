import express from "express";
import { authenticateTokenMiddleware } from "../middlewares/authenticateToken.js";
import { requireRole } from "../middlewares/requireRole.js";
import * as c from "../controllers/addon.controller.js";

const router = express.Router();
// Per-route guards: this router shares the /api/auth/admin prefix with others,
// so a router-wide `use` would also run for their requests.
const guard = [authenticateTokenMiddleware, requireRole("admin")];

router.get("/addons/config", ...guard, c.config);
router.post("/events/:eventId/addon-orders", ...guard, c.create);
router.get("/addon-orders", ...guard, c.list);
router.get("/addon-orders/:orderId", ...guard, c.get);
router.post("/addon-orders/:orderId/verify", ...guard, c.verify);
router.post("/addon-orders/:orderId/cancel", ...guard, c.cancel);

export default router;
