// What happens to each collection when someone deletes their account:
//   users           kept (orders point at it) but email and password replaced, marked deleted
//   profiles        kept for comment links; name, phone and the rest removed
//   adminprofiles   kept with the organization name for past events; contacts and accounts removed
//   orders          kept for the organizer's accounts; phone, form answers and receipt link removed.
//                   The receipt number stays, so a receipt cannot be used twice. Unpaid holds are released.
//   reservations    the same as orders
//   addon orders    receipt link removed
//   comments        text removed, likes removed
//   wishlist, notifications, visit records, followed organizers, app sessions   removed
//   invitations     kept (the organizer's guest list); this email and its phone removed
//   scan and audit logs   kept; this person's name, email, phone and address removed
//   Telegram        unlinked; the Telegram person keeps their own name and phone
// Server log files hold masked emails and are removed by age.
//
// Every step is safe to run again. The password is replaced last, so a run that
// stopped halfway is finished by signing in and deleting again.
import crypto from "node:crypto";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { ReservationModel } from "../models/reservation.model.js";
import { AddonOrder } from "../models/addonOrder.model.js";
import { CommentModel } from "../models/comment.model.js";
import { wishlistModel } from "../models/wishlist.model.js";
import { notificationModel } from "../models/notification.model.js";
import { InsightVisit } from "../models/insightVisit.model.js";
import { Invitation } from "../models/invitation.model.js";
import { ScanLog } from "../models/scanLog.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { Event } from "../models/events.model.js";
import { endTelegramAccess } from "./telegramAccount.service.js";
import { endAppSessions } from "./appSession.service.js";
import { dropVisitor } from "./insightBuffer.service.js";
import { releaseSeats } from "./orderSeats.service.js";
import { recordAudit } from "./audit.service.js";
import { forgetAccount } from "../utils/accountState.js";
import {
  clearEventsCache,
  clearSingleEventCache,
  clearTicketCache,
  clearTicketInfoCache,
  clearWishListCache,
} from "../config/redis.js";

const NAME = "Deleted account";

const clearPages = async (ids) => {
  await clearEventsCache();
  await Promise.all(ids.map((id) => clearSingleEventCache(String(id))));
};

/** Takes coming events off sale. Answers with a way to put them back. */
export async function unpublishComing(events) {
  const ids = events.filter((e) => e.status === "published").map((e) => e._id);
  const set = async (from, to) => {
    await Event.updateMany({ _id: { $in: ids }, status: from }, { $set: { status: to } });
    await clearPages(ids);
  };
  await set("published", "draft");
  return () => set("draft", "published");
}

async function releaseHolds(userId) {
  const pending = await UserTicketModel.find({ userId, status: "pending" }).select("_id").lean();
  for (const { _id } of pending) {
    const order = await UserTicketModel.findOneAndUpdate({ _id, status: "pending" }, { $set: { status: "cancelled" } }).lean();
    if (order) await releaseSeats(order.ticketId, order.quantity);
  }
  await ReservationModel.updateMany({ user: userId, status: "pending" }, { $set: { status: "cancelled" } });
}

async function eraseOrders(userId) {
  await releaseHolds(userId);
  const orderIds = await UserTicketModel.find({ userId }).distinct("_id");
  // A door sale is under the seller, but the payer details are the buyer's.
  await UserTicketModel.updateMany(
    { userId, channel: { $ne: "door" } },
    { $set: { phone: "", receiptUrl: "" }, $unset: { attendees: "", payerName: "" } },
  );
  await ReservationModel.updateMany({ user: userId }, { $unset: { guestName: "", phone: "", receiptUrl: "" } });
  await ScanLog.updateMany({ orderId: { $in: orderIds } }, { $set: { buyerName: NAME } });
  await clearTicketCache(userId);
  await Promise.all(orderIds.map((id) => clearTicketInfoCache(String(id))));
}

async function eraseOrganizer(userId) {
  const profile = await AdminProfile.findOne({ userId }).select("_id").lean();
  if (!profile) return;
  await AddonOrder.updateMany({ adminId: profile._id }, { $set: { receiptUrl: "" } });
  const gone = [
    "dateOfBirth", "nationality", "bio", "address", "Gender", "avatarUrl", "country", "city", "region",
    "streetAddress", "coverPage", "idDocument", "businessLicense", "companyLogo",
  ];
  await AdminProfile.updateOne(
    { _id: profile._id },
    {
      $set: { firstName: "Deleted", lastName: "account", phone: "", email: "", paymentMethods: [] },
      $unset: Object.fromEntries(gone.map((field) => [field, ""])),
    },
  );
}

async function erasePersonal(userId, email) {
  const gone = ["username", "phone", "dateOfBirth", "nationality", "bio", "avatarUrl", "address", "Gender"];
  await ProfileModel.updateOne(
    { userId },
    { $set: { fullName: NAME }, $unset: Object.fromEntries(gone.map((field) => [field, ""])) },
  );
  await CommentModel.updateMany({ userId }, { $set: { text: "This comment was removed", isDeleted: true } });
  await CommentModel.updateMany({ likes: userId }, { $pull: { likes: userId } });
  await wishlistModel.deleteMany({ userId });
  await clearWishListCache(userId);
  await notificationModel.deleteMany({ userId });
  await AdminProfile.updateMany({ followers: userId }, { $pull: { followers: userId } });
  await Invitation.updateMany({ email }, { $set: { guestName: NAME }, $unset: { email: "", phone: "" } });
}

async function eraseRecords(userId) {
  const visitors = await InsightVisit.find({ userId }).distinct("visitorId");
  await Promise.all(visitors.map(dropVisitor));
  await InsightVisit.deleteMany({ userId });
  await ScanLog.updateMany({ scannerId: userId }, { $set: { scannerEmail: "" } });
  await AuditLog.updateMany({ actorId: userId }, { $set: { actorEmail: "", ip: "", userAgent: "" } });
  await AuditLog.updateMany(
    { actorId: userId, action: "organizer.details" },
    { $unset: { "metadata.before.phone": "", "metadata.after.phone": "" } },
  );
}

// One write: from here nobody can sign in as this account.
const closeUser = (userId) =>
  UserModel.updateOne(
    { _id: userId },
    {
      $set: {
        email: `deleted-${userId}@deleted.invalid`,
        // Not a password hash, so no password can ever match it.
        password: crypto.randomBytes(32).toString("hex"),
        refreshTokens: [],
        deletedAt: new Date(),
        isProfileComplete: false,
      },
      $unset: { googleId: "", resetToken: "", resetTokenExpires: "", language: "" },
    },
  );

export async function eraseAccount(userId, email) {
  await eraseOrders(userId);
  await eraseOrganizer(userId);
  await erasePersonal(userId, email);
  await eraseRecords(userId);
  await endTelegramAccess(userId);
  await closeUser(userId);
  await endAppSessions(userId);
  forgetAccount(userId);
  await recordAudit({
    req: { user: { id: userId } },
    action: "account.delete",
    entityType: "user",
    entityId: userId,
    message: "Account deleted by its owner in the app",
  });
}
