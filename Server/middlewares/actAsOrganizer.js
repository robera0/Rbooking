// Lets the super admin use the organizer's own endpoints for one organizer.
// The handlers then see that organizer, so their validation and ownership
// checks apply unchanged. Every change is recorded under the super admin.
import mongoose from "mongoose";
import { AdminProfile } from "../models/adminProfile.model.js";
import { UserModel } from "../models/user.model.js";
import { recordAudit } from "../service/audit.service.js";

const ROLES = ["admin", "club_owner"];

export async function actAsOrganizer(req, res, next) {
  try {
    const { adminId } = req.params;
    const profile = mongoose.isValidObjectId(adminId)
      ? await AdminProfile.findById(adminId).select("userId organizationName").lean()
      : null;
    const owner = profile
      ? await UserModel.findById(profile.userId).select("email role").lean()
      : null;
    if (!owner || !ROLES.includes(owner.role)) {
      return res.status(404).json({ success: false, message: "Organizer not found" });
    }

    const actor = req.user;
    const name = profile.organizationName || owner.email;
    // Only server code can set these, so a browser cannot ask to be someone.
    req.actor = actor;
    req.actingUser = { id: String(profile.userId), email: owner.email, role: owner.role };
    req.user = req.actingUser;

    if (req.method !== "GET") {
      const path = req.path;
      res.on("finish", () => {
        if (res.statusCode >= 400) return;
        recordAudit({
          req: { user: actor, ip: req.ip, headers: req.headers },
          action: "organizer.act",
          entityType: "organizer",
          entityId: adminId,
          message: `Changed on behalf of ${name}: ${req.method} ${path}`,
          metadata: { method: req.method, path, fields: Object.keys(req.body || {}) },
        });
      });
    }
    return next();
  } catch (error) {
    return next(error);
  }
}
