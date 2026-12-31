// Mounted inside the super admin router, which already checks who is asking.
import express from "express";
import catchAsync from "../errors/catchAsync.js";
import { createUsher, deleteUsher, listUshers, openEvents, resetUsherPassword, updateUsher } from "../service/superAdminUshers.service.js";

const router = express.Router();
const answer = (work, status = 200) =>
  catchAsync(async (req, res) => res.status(status).json({ success: true, data: (await work(req)) ?? null }));

router.get("/", answer(() => listUshers()));
router.get("/events", answer(() => openEvents()));
router.post("/", answer((req) => createUsher(req, req.body), 201));
router.patch("/:usherId", answer((req) => updateUsher(req, req.params.usherId, req.body)));
router.post("/:usherId/password", answer((req) => resetUsherPassword(req, req.params.usherId)));
router.delete("/:usherId", answer((req) => deleteUsher(req, req.params.usherId)));

export default router;
