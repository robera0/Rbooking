// Deleting your own account from the phone app: the password, and what stops it.
// What is removed is in appAccountErase.service.js.
import { UserModel } from "../models/user.model.js";
import { comparePassword } from "./password.js";
import { eraseAccount, unpublishComing } from "./appAccountErase.service.js";
import { comingEventsOf, hasComingTickets, ticketsHeldOn } from "./appAccountHolds.service.js";

const refuse = (status, message, code) => ({ status, message, ...(code && { code }) });

const SOLD = "You have sold tickets for an event that has not happened yet. Delete your account after it.";
const PAYING = "Someone is paying for a ticket to your event. Please try again in a little while.";
const AHEAD = "You still have a ticket for a coming event. You will lose access to it if you delete your account.";

async function organizerRefusal(events) {
  const { sold, held } = await ticketsHeldOn(events);
  if (sold) return refuse(409, SOLD, "TICKETS_SOLD");
  return held ? refuse(409, PAYING, "PAYMENT_WAITING") : null;
}

// Unpublished first, so nothing more is sold while the answer is checked again.
async function closeEvents(userId) {
  const events = await comingEventsOf(userId);
  const before = await organizerRefusal(events);
  if (before) return before;
  const restore = await unpublishComing(events);
  const after = await organizerRefusal(events);
  if (after) await restore();
  return after;
}

/**
 * Answers with what to tell the person when it is refused, and nothing when the
 * account is gone. `user` is req.user of an app request.
 */
export async function deleteOwnAccount({ id, app }, { password, confirmTickets }) {
  const account = await UserModel.findById(id).select("email password").lean();
  const usable = typeof password === "string" && password.length <= 200 && account?.password?.startsWith("$2");
  // Not 401: the app takes that as "signed out".
  if (!usable || !(await comparePassword(password, account.password))) return refuse(403, "Wrong password");
  // Before events are touched, so a refusal here changes nothing.
  if (confirmTickets !== true && (await hasComingTickets(id))) return refuse(409, AHEAD, "TICKETS_AHEAD");
  if (app.slot === "organizer") {
    const refused = await closeEvents(id);
    if (refused) return refused;
  }
  await eraseAccount(id, account.email);
  return null;
}
