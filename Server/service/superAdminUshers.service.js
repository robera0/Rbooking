// The super admin's side of gate staff accounts. A password is shown once, when
// it is made; only its hash is kept.
import mongoose from "mongoose";
import AppError from "../errors/AppError.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { Event } from "../models/events.model.js";
import { ScanLog } from "../models/scanLog.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { Usher } from "../models/usher.model.js";
import { gateProblem } from "../utils/eventAccess.js";
import { cleanUsername, makePassword, suggestUsername } from "../utils/usherCredentials.js";
import { recordAudit } from "./audit.service.js";
import { hashPasswords } from "./password.js";
import { getLimits } from "./platformLimits.service.js";
import { endUsherSessions } from "./usherSession.service.js";

const MAX_EVENTS = 100;
const NAME_TRIES = 20;

function cleanName(value) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) throw new AppError("Enter the person's name (2 to 80 letters).", 400);
  return name;
}

async function cleanEvents(value) {
  if (!Array.isArray(value) || value.length > MAX_EVENTS || !value.every((id) => typeof id === "string" && mongoose.isValidObjectId(id))) {
    throw new AppError("Choose events from the list.", 400);
  }
  const ids = [...new Set(value)];
  const found = await Event.countDocuments({ _id: { $in: ids }, deletedAt: null });
  if (found !== ids.length) throw new AppError("One of these events no longer exists. Reload the page.", 400);
  return ids;
}

async function freeUsername(wanted, name) {
  if (wanted) {
    const username = cleanUsername(wanted);
    if (!username) throw new AppError("A username has 3 to 30 letters or numbers, without spaces.", 400);
    if (await Usher.exists({ username })) throw new AppError("That username is taken.", 409);
    return username;
  }
  for (let i = 0; i < NAME_TRIES; i += 1) {
    const username = suggestUsername(name);
    if (!(await Usher.exists({ username }))) return username;
  }
  throw new AppError("Please type a username.", 409);
}

async function find(id) {
  const usher = mongoose.isValidObjectId(id) ? await Usher.findById(id).lean() : null;
  if (!usher) throw new AppError("This account no longer exists.", 404);
  return usher;
}

const countBy = async (Model, match, field, sum = 1) =>
  new Map((await Model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, n: { $sum: sum } } }])).map((r) => [String(r._id), r.n]));

async function withDetails(ushers) {
  const ids = ushers.map((u) => u._id);
  const [events, limits, scans, sales] = await Promise.all([
    Event.find({ _id: { $in: ushers.flatMap((u) => u.eventIds) }, deletedAt: null }).select("name dates status").lean(),
    getLimits(),
    countBy(ScanLog, { scannerId: { $in: ids }, result: "checked_in" }, "scannerId"),
    countBy(UserTicketModel, { soldBy: { $in: ids } }, "soldBy", "$quantity"),
  ]);
  const byId = new Map(events.map((e) => [String(e._id), { id: String(e._id), name: e.name, startsAt: e.dates?.start?.dateTime ?? null, over: Boolean(gateProblem(e, Date.now(), limits.gateGraceHours)) }]));
  return ushers.map((u) => ({
    id: String(u._id),
    name: u.name,
    username: u.username,
    active: u.active,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    events: u.eventIds.map((id) => byId.get(String(id))).filter(Boolean),
    checkedIn: scans.get(String(u._id)) ?? 0,
    sold: sales.get(String(u._id)) ?? 0,
  }));
}

/** Events people can still be let into, soonest first, to choose from. */
export async function openEvents(now = Date.now()) {
  const [events, limits] = await Promise.all([
    Event.find({ status: { $nin: ["draft", "cancelled"] }, deletedAt: null }).select("name dates status adminId").lean(),
    getLimits(),
  ]);
  const open = events.filter((e) => !gateProblem(e, now, limits.gateGraceHours));
  const organizers = await AdminProfile.find({ _id: { $in: open.map((e) => e.adminId) } }).select("organizationName").lean();
  const names = new Map(organizers.map((o) => [String(o._id), o.organizationName]));
  const start = (e) => e.dates?.start?.dateTime ?? null;
  return open
    .sort((a, b) => new Date(start(a) ?? 8.64e15) - new Date(start(b) ?? 8.64e15))
    .map((e) => ({ id: String(e._id), name: e.name, startsAt: start(e), organizer: names.get(String(e.adminId)) ?? "" }));
}

export const listUshers = async () => withDetails(await Usher.find().sort({ active: -1, createdAt: -1 }).limit(500).lean());

const one = async (id) => (await withDetails([await find(id)]))[0];

const note = (req, action, usher, message, extra = {}) =>
  recordAudit({ req, action: `usher.${action}`, entityType: "usher", entityId: usher._id, message, ...extra });

export async function createUsher(req, body = {}) {
  const name = cleanName(body.name);
  const eventIds = await cleanEvents(body.eventIds ?? []);
  const username = await freeUsername(body.username, name);
  const password = makePassword();
  const usher = await Usher.create({ name, username, eventIds, password: await hashPasswords(password), createdBy: req.user.id });
  await note(req, "create", usher, `Gate staff account made for ${name} (${username})`, { metadata: { eventIds } });
  return { usher: await one(usher._id), password };
}

export async function updateUsher(req, id, body = {}) {
  const before = await find(id);
  const changes = {
    ...(body.name !== undefined && { name: cleanName(body.name) }),
    ...(body.eventIds !== undefined && { eventIds: await cleanEvents(body.eventIds) }),
    ...(typeof body.active === "boolean" && { active: body.active }),
  };
  if (!Object.keys(changes).length) throw new AppError("Nothing to change.", 400);
  await Usher.updateOne({ _id: before._id }, { $set: changes, ...(changes.active === false && { $inc: { sessionVersion: 1 } }) });
  if (changes.active === false) await endUsherSessions(before._id);
  await note(req, "update", before, `Gate staff account ${before.username} changed`, {
    before: { name: before.name, eventIds: before.eventIds.map(String), active: before.active },
    after: changes,
  });
  return one(id);
}

export async function resetUsherPassword(req, id) {
  const usher = await find(id);
  const password = makePassword();
  await Usher.updateOne({ _id: usher._id }, { $set: { password: await hashPasswords(password) }, $inc: { sessionVersion: 1 } });
  await endUsherSessions(usher._id);
  await note(req, "password", usher, `New password made for gate staff ${usher.username}`);
  return { usher: await one(id), password };
}

/** Their scans and sales stay in the records. */
export async function deleteUsher(req, id) {
  const usher = await find(id);
  await Usher.deleteOne({ _id: usher._id });
  await endUsherSessions(usher._id);
  await note(req, "delete", usher, `Gate staff account ${usher.username} (${usher.name}) deleted`);
}
