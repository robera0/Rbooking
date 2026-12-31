// What buyers browse, and what a club owner and the platform manage. Only real
// records are listed: a club with no tables does not appear.
import mongoose from "mongoose";
import { ClubModel } from "../models/club.model.js";
import { ClubTableModel, HOLDING, ReservationModel } from "../models/reservation.model.js";
import AppError from "../errors/AppError.js";
import { tonight } from "../utils/clubNight.js";
import { expireHolds, openClub, withQr } from "./clubBooking.service.js";
import { cleanHold, cleanHours, cleanMethods } from "../utils/clubInput.js";
import { recordAudit } from "./audit.service.js";
import { accountBlocked } from "../utils/accountState.js";

const fail = (message, status = 400) => new AppError(message, status);
const text = (value, max) => String(value ?? "").trim().slice(0, max);
const PUBLIC = "name description vibe dressCode coverPage address openingHours timezone holdMinutes";

export async function listClubs() {
  const clubs = await ClubModel.find({ isActive: true, acceptsReservations: true }).select(`${PUBLIC} owner`).sort({ name: 1 }).limit(200).lean();
  const stats = await ClubTableModel.aggregate([
    { $match: { club: { $in: clubs.map((c) => c._id) }, isActive: true } },
    { $group: { _id: "$club", tables: { $sum: 1 }, fromPrice: { $min: "$price" }, seats: { $sum: "$capacity" } } },
  ]);
  const byClub = new Map(stats.map((s) => [String(s._id), s]));
  const blocked = await Promise.all(clubs.map((c) => accountBlocked(c.owner)));
  return clubs.flatMap(({ owner, ...club }, i) => {
    const found = byClub.get(String(club._id));
    return found && !blocked[i] ? [{ ...club, tables: found.tables, seats: found.seats, fromPrice: found.fromPrice }] : [];
  });
}

export async function clubDetail(clubId, night) {
  const club = await openClub(clubId);
  const on = /^\d{4}-\d{2}-\d{2}$/.test(night) ? night : tonight();
  await expireHolds();
  const [tables, taken] = await Promise.all([
    ClubTableModel.find({ club: club._id, isActive: true }).sort({ section: 1, price: 1, name: 1 }).lean(),
    ReservationModel.find({ club: club._id, night: on, status: { $in: HOLDING } }).distinct("table"),
  ]);
  const gone = new Set(taken.map(String));
  const fields = PUBLIC.split(" ");
  return {
    club: Object.fromEntries([["_id", club._id], ...fields.map((f) => [f, club[f]])]),
    paymentMethods: (club.paymentMethods ?? []).map(({ provider, accountNumber, receiverName }) => ({ provider, accountNumber, receiverName })),
    night: on,
    tables: tables.map((t) => ({ ...t, taken: gone.has(String(t._id)) })),
  };
}

export const myReservations = async (userId) => {
  await expireHolds();
  return ReservationModel.find({ user: userId }).sort({ createdAt: -1 }).limit(100).populate({ path: "club", select: PUBLIC + " paymentMethods" }).lean();
};

export async function ownedClub(userId) {
  const club = await ClubModel.findOne({ owner: userId });
  if (!club) throw fail("No club is linked to this account", 404);
  return club;
}

export async function updateClub(userId, input = {}, coverPage) {
  const club = await ownedClub(userId);
  const has = (key) => input[key] !== undefined;
  const limits = { name: 80, description: 600, vibe: 80, dressCode: 120 };
  const words = Object.fromEntries(Object.entries(limits).filter(([k]) => has(k)).map(([k, max]) => [k, text(input[k], max)]));
  if (words.name === "") throw fail("The club needs a name");
  const hold = has("holdMinutes") ? cleanHold(input.holdMinutes) : undefined;
  club.set({
    ...words,
    ...(has("holdMinutes") && { holdMinutes: hold }),
    ...(has("acceptsReservations") && { acceptsReservations: input.acceptsReservations === true || input.acceptsReservations === "true" }),
    ...(has("paymentMethods") && { paymentMethods: cleanMethods(input.paymentMethods) }),
    ...(has("openingHours") && { openingHours: cleanHours(input.openingHours) }),
    ...(has("city") && { "address.city": text(input.city, 60) }),
    ...(has("streetAddress") && { "address.streetAddress": text(input.streetAddress, 160) }),
    ...(coverPage && { coverPage }),
  });
  if ((has("paymentMethods") || has("acceptsReservations")) && club.acceptsReservations && !club.paymentMethods.length) {
    throw fail("Add an account guests can pay into, or turn reservations off");
  }
  await club.save();
  return club;
}

const tableFields = (input, partial) => {
  const out = {};
  const number = (key, min, max, whole) => {
    // An emptied minimum spend means there is none.
    if (key === "minSpend" && input[key] === "") out[key] = 0;
    if (input[key] === undefined || input[key] === "") return;
    const value = Number(input[key]);
    if (!(value >= min && value <= max) || (whole && !Number.isInteger(value))) throw fail(`Check the ${key}`);
    out[key] = value;
  };
  number("capacity", 1, 100, true);
  number("price", 0, 10_000_000);
  number("minSpend", 0, 10_000_000);
  if (input.name !== undefined) out.name = text(input.name, 60);
  if (input.section !== undefined) out.section = text(input.section, 60) || "Main floor";
  if (["table", "couch", "booth"].includes(input.kind)) out.kind = input.kind;
  if (!partial && (!out.name || out.capacity === undefined || out.price === undefined)) {
    throw fail("A table needs a name, a number of seats and a price");
  }
  if (out.name === "") throw fail("A table needs a name");
  return out;
};

export const ownerTables = async (userId) =>
  ClubTableModel.find({ club: (await ownedClub(userId))._id, isActive: true }).sort({ section: 1, name: 1 }).lean();

export const addTable = async (userId, input = {}) =>
  ClubTableModel.create({ ...tableFields(input, false), club: (await ownedClub(userId))._id });

export async function changeTable(userId, tableId, input) {
  const club = await ownedClub(userId);
  const table = mongoose.isValidObjectId(tableId)
    ? await ClubTableModel.findOneAndUpdate({ _id: tableId, club: club._id, isActive: true }, input, { new: true })
    : null;
  if (!table) throw fail("Table not found", 404);
  return table;
}
export const updateTable = (userId, tableId, input = {}) => changeTable(userId, tableId, tableFields(input, true));
// Hidden, not deleted: past reservations still name it.
export const removeTable = (userId, tableId) => changeTable(userId, tableId, { isActive: false });

export async function clubReservations(userId, night) {
  const club = await ownedClub(userId);
  await expireHolds();
  const rows = await ReservationModel.find({
    club: club._id,
    ...(/^\d{4}-\d{2}-\d{2}$/.test(night) && { night }),
    // A lapsed unpaid hold stays visible only where money may have moved.
    $or: [{ status: { $ne: "expired" } }, { amount: { $gt: 0 } }],
  }).select("-qrCode").sort({ night: -1, createdAt: -1 }).limit(500).lean();
  const sold = rows.filter((r) => r.status === "confirmed" || r.status === "checked_in");
  return {
    reservations: rows,
    totals: {
      reservations: sold.length,
      guests: sold.reduce((sum, r) => sum + r.partySize, 0),
      revenue: sold.reduce((sum, r) => sum + r.amount, 0),
      arrived: rows.filter((r) => r.status === "checked_in").length,
    },
  };
}

export async function ownerCancel(userId, reservationId) {
  const club = await ownedClub(userId);
  const cancelled = mongoose.isValidObjectId(reservationId)
    ? await ReservationModel.findOneAndUpdate({ _id: reservationId, club: club._id, status: { $in: ["pending", "confirmed"] } }, { status: "cancelled" }, { new: true })
    : null;
  if (!cancelled) throw fail("This reservation cannot be cancelled", 409);
  return cancelled;
}

// For a guest whose payment the server could not check: the owner has seen the
// money in their own account and says so.
export async function ownerConfirm(req, reservationId) {
  const club = await ownedClub(req.user.id);
  const found = mongoose.isValidObjectId(reservationId)
    ? await ReservationModel.findOne({ _id: reservationId, club: club._id, status: { $in: ["pending", "expired"] }, night: { $gte: tonight() } })
    : null;
  if (!found) throw fail("Only an unpaid reservation for a coming night can be marked as paid", 409);
  try {
    found.set({ status: "confirmed", holdExpiresAt: undefined, paidAt: new Date(), qrCode: await withQr(found.reservationNo) });
    await found.save();
  } catch (error) {
    if (error.code === 11000) throw fail("That table or guest already has another reservation that night", 409);
    throw error;
  }
  await recordAudit({ req, action: "club.reservation.confirm", entityType: "reservation", entityId: String(found._id), message: `${found.reservationNo} marked as paid by the club` });
  return found;
}

export async function allClubs() {
  const clubs = await ClubModel.find().populate({ path: "owner", select: "email" }).sort({ createdAt: -1 }).limit(500).lean();
  const [tables, bookings] = await Promise.all([
    ClubTableModel.aggregate([{ $match: { isActive: true } }, { $group: { _id: "$club", n: { $sum: 1 } } }]),
    ReservationModel.aggregate([
      { $match: { status: { $in: ["confirmed", "checked_in"] } } },
      { $group: { _id: "$club", n: { $sum: 1 }, revenue: { $sum: "$amount" } } },
    ]),
  ]);
  const count = (rows, id) => rows.find((r) => String(r._id) === String(id));
  return clubs.map((c) => ({
    id: String(c._id),
    name: c.name,
    city: c.address?.city ?? "",
    owner: c.owner?.email ?? "",
    isActive: c.isActive,
    acceptsReservations: c.acceptsReservations,
    tables: count(tables, c._id)?.n ?? 0,
    reservations: count(bookings, c._id)?.n ?? 0,
    revenue: count(bookings, c._id)?.revenue ?? 0,
  }));
}

export async function setClubActive(req, clubId, isActive) {
  const club = mongoose.isValidObjectId(clubId)
    ? await ClubModel.findByIdAndUpdate(clubId, { isActive: isActive === true }, { new: true })
    : null;
  if (!club) throw fail("Club not found", 404);
  await recordAudit({ req, action: "club.status", entityType: "club", entityId: String(club._id), message: `Club “${club.name}” ${club.isActive ? "shown" : "hidden"}` });
  return { id: String(club._id), isActive: club.isActive };
}
