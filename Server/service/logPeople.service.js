// Adds who a log entry is about: the log files keep only a user id, so the
// email and phone are looked up when a super admin reads them.
import mongoose from "mongoose";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { TelegramAccount } from "../models/telegramAccount.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { Usher } from "../models/usher.model.js";
import { PLACEHOLDER_DOMAIN } from "./telegramAccount.service.js";

const idOf = (entry) => String(entry.verifier?.userId ?? entry.user?.id ?? "");
const orderOf = (entry) => String(entry.ticket?.userTicketId ?? "");
const validIds = (ids) => [...new Set(ids)].filter((id) => /^[0-9a-f]{24}$/i.test(id));
const by = (rows, key) => new Map(rows.map((row) => [String(row[key]), row]));

async function lookUp(userIds, orderIds) {
  const mine = { userId: { $in: userIds } };
  const [users, profiles, organizers, telegram, orders, ushers] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).select("email").lean(),
    ProfileModel.find(mine).select("userId phone").lean(),
    AdminProfile.find(mine).select("userId phone").lean(),
    TelegramAccount.find(mine).select("userId phone").lean(),
    UserTicketModel.find({ _id: { $in: orderIds } }).select("userId phone").lean(),
    Usher.find({ _id: { $in: userIds } }).select("username").lean(),
  ]);
  return {
    // Gate staff have a username where others have an email.
    users: by([...users, ...ushers.map((u) => ({ _id: u._id, email: u.username }))], "_id"),
    phones: [profiles, organizers, telegram].map((rows) => by(rows, "userId")),
    orders: by(orders, "_id"),
  };
}

export async function withPeople(entries) {
  const userIds = validIds(entries.map(idOf));
  if (!userIds.length || mongoose.connection.readyState !== 1) return entries;
  try {
    const { users, phones, orders } = await lookUp(userIds, validIds(entries.map(orderOf)));
    return entries.map((entry) => {
      const id = idOf(entry);
      const user = users.get(id);
      if (!user) return entry;
      const order = orders.get(orderOf(entry));
      // Only the buyer's own order says anything about their phone.
      const orderPhone = String(order?.userId) === id ? order.phone : "";
      const telegram = user.email.endsWith(PLACEHOLDER_DOMAIN);
      return {
        ...entry,
        person: {
          email: telegram ? "" : user.email,
          phone: orderPhone || phones.map((rows) => rows.get(id)?.phone).find(Boolean) || "",
          ...(telegram && { telegram }),
        },
      };
    });
  } catch (error) {
    // The log itself matters more than the names in it.
    console.error("Could not look up the people in the log:", error.message);
    return entries;
  }
}
