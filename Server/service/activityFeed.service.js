// What happened on the platform: the day's log lines and the audit trail as one
// list, and the story of a single order.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import mongoose from "mongoose";
import { AuditLog } from "../models/auditLog.model.js";
import { UserModel } from "../models/user.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { logDirectory, redact } from "../utils/logger.js";
import { CATEGORIES, describeEntry } from "../utils/activityEntry.js";
import AppError from "../errors/AppError.js";

const PAGE_SIZE = 50;
// A very busy day is cut to its newest entries so memory stays bounded.
const MAX_ENTRIES = 5000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const logDays = () => {
  const dir = logDirectory();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .map((file) => file.match(/^app-(\d{4}-\d{2}-\d{2})\.log$/)?.[1])
    .filter(Boolean)
    .sort()
    .reverse();
};

// `keep` picks raw lines and `accept` picks entries, both before the cap, so a
// search reaches the whole day.
async function readEntries(day, keep = () => true, accept = () => true) {
  const file = path.join(logDirectory(), `app-${day}.log`);
  if (!fs.existsSync(file)) return [];
  let entries = [];
  for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
    if (!line || !keep(line)) continue;
    try {
      const entry = JSON.parse(line);
      const described = describeEntry(entry);
      if (described && accept(described)) entries.push(described);
    } catch {
      // A half-written line is skipped.
    }
    if (entries.length > MAX_ENTRIES * 2) entries = entries.slice(-MAX_ENTRIES);
  }
  return entries.slice(-MAX_ENTRIES);
}

const fromAudit = (row) => ({
  time: new Date(row.createdAt).toISOString(),
  category: "admin",
  outcome: "success",
  title: row.message || row.action,
  detail: row.metadata?.reason || "",
  who: row.actorEmail || "",
  userId: row.actorId ? String(row.actorId) : "",
});

async function withNames(entries) {
  const ids = [...new Set(entries.map((e) => e.userId).filter((id) => mongoose.isValidObjectId(id)))];
  const users = await UserModel.find({ _id: { $in: ids } }).select("email").lean();
  const emails = new Map(users.map((u) => [String(u._id), u.email]));
  return entries.map((e) => ({ ...e, who: e.who || emails.get(e.userId) || "" }));
}

const newestFirst = (a, b) => b.time.localeCompare(a.time);

// What a search box entry can refer to: the text itself, the people whose email
// contains it, and the order behind an order number.
async function searchTerms(q) {
  if (!q) return null;
  const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const [userIds, order] = await Promise.all([
    UserModel.find({ email: regex }).distinct("_id"),
    UserTicketModel.findOne({ orderNo: q }).select("_id").lean(),
  ]);
  const orderId = order ? String(order._id) : null;
  return {
    regex,
    userIds: new Set(userIds.map(String)),
    needles: [q, orderId].filter(Boolean).map((n) => n.toLowerCase()),
    entityIds: [q, orderId].filter(Boolean),
  };
}

export async function getActivityFeed({ date, category = "", outcome = "", q = "", page = 1 } = {}) {
  if (date && !DAY_PATTERN.test(date)) throw new AppError("Invalid date", 400);
  if (category && !CATEGORIES.includes(category)) throw new AppError("Unknown category", 400);
  if (outcome && !["success", "failed"].includes(outcome)) throw new AppError("Unknown outcome", 400);
  if (typeof q !== "string" || q.length > 200) throw new AppError("Invalid search", 400);

  const today = new Date().toISOString().slice(0, 10);
  const dates = [...new Set([today, ...logDays()])].sort().reverse();
  const day = date || dates[0];
  // Log files are named by UTC day, so the audit trail uses the same day.
  const { from, to } = { from: new Date(`${day}T00:00:00Z`), to: new Date(`${day}T23:59:59.999Z`) };
  const found = await searchTerms(q.trim());
  const matches = (e) =>
    (!category || e.category === category) &&
    (!found ||
      found.userIds.has(e.userId) ||
      found.needles.some((n) => `${e.title} ${e.detail} ${e.who} ${e.userId} ${e.ref || ""} ${e.requestId || ""}`.toLowerCase().includes(n)));
  const audit = await AuditLog.find({
    createdAt: { $gte: from, $lte: to },
    ...(found && { $or: [{ message: found.regex }, { actorEmail: found.regex }, { entityId: { $in: found.entityIds } }] }),
  }).sort({ createdAt: -1 }).limit(MAX_ENTRIES).lean();

  const matching = await withNames([
    ...(await readEntries(day, undefined, matches)),
    ...audit.map(fromAudit).filter((e) => !category || e.category === category),
  ]);
  const counts = {
    success: matching.filter((e) => e.outcome === "success").length,
    failed: matching.filter((e) => e.outcome === "failed").length,
  };
  const shown = matching.filter((e) => !outcome || e.outcome === outcome).sort(newestFirst);
  const pages = Math.max(Math.ceil(shown.length / PAGE_SIZE), 1);
  const current = Math.min(Math.max(Math.floor(Number(page)) || 1, 1), pages);

  return {
    date: day,
    dates,
    counts,
    total: shown.length,
    page: current,
    pages,
    limit: PAGE_SIZE,
    entries: redact(shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), "entries").map((e, i) => ({
      ...e,
      // Redaction masks emails; the super admin needs to know who it was.
      who: shown[(current - 1) * PAGE_SIZE + i].who,
    })),
  };
}

const step = (time, title, detail = "", outcome = "info") => ({
  time: new Date(time).toISOString(), title, detail, outcome,
});

// A super admin opening order pages, even when one fails to load, did nothing
// to the order.
const isAdminLooking = (line) =>
  line.includes('"method":"GET"') && line.includes("/super_admin/orders");

export async function getOrderTimeline(orderId) {
  const order = mongoose.isValidObjectId(orderId)
    ? await UserTicketModel.findById(orderId).lean()
    : null;
  if (!order) throw new AppError("Order not found", 404);

  const created = order.createdAt || order.purchasedAt || order._id.getTimestamp?.();
  const audit = await AuditLog.find({ entityId: String(order._id) }).limit(100).lean();
  // Only log days the order could appear on, newest first, at most two weeks.
  const firstDay = new Date(created).toISOString().slice(0, 10);
  const days = logDays().filter((day) => day >= firstDay).slice(0, 14);
  const fromLog = [];
  const aboutOrder = (line) =>
    (line.includes(String(order._id)) || line.includes(order.orderNo)) && !isAdminLooking(line);
  for (const day of days) {
    fromLog.push(...(await readEntries(day, aboutOrder)));
  }

  const steps = [
    step(created, "Order created", `${order.quantity} ticket(s) · ${order.totalAmount} Birr`),
    ...fromLog.filter((e) => e.category !== "admin" || e.outcome === "failed")
      .map((e) => step(e.time, e.title, e.detail, e.outcome)),
    ...audit.map((row) => step(row.createdAt, row.message || row.action, row.actorEmail || "", "success")),
  ];
  if (order.status === "pending" && order.expiresAt) {
    steps.push(step(order.expiresAt, "Payment window ends", "Seats are released if still unpaid"));
  }
  if (order.checked?.checkedInAt) steps.push(step(order.checked.checkedInAt, "Checked in", "", "success"));
  return steps.sort((a, b) => a.time.localeCompare(b.time));
}
