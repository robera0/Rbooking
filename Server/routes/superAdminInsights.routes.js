// Mounted inside the super admin router, which already checks the sign-in and role.
import express from "express";
import {
  download, issues, reports, settings, updateIssue, updateSettings, visit, visits,
} from "../controllers/superAdminInsights.controller.js";

const router = express.Router();

for (const [name, handler] of Object.entries(reports)) router.get(`/${name}`, handler);
router.get("/issues", issues);
router.patch("/issues/:id", updateIssue);
router.get("/visits", visits);
router.get("/visits/:visitId", visit);
router.get("/export", download);
router.get("/settings", settings);
router.patch("/settings", updateSettings);

export default router;
