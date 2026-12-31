// A suspended organizer's events stop selling.
import { AdminProfile } from "../models/adminProfile.model.js";
import { accountBlocked } from "../utils/accountState.js";

export async function organizerProblem(event) {
  if (!event?.adminId) return "";
  const profile = await AdminProfile.findById(event.adminId).select("userId").lean();
  // Older events store the user id itself.
  return (await accountBlocked(profile?.userId ?? event.adminId)) ? "Ticket sales for this event are paused" : "";
}
