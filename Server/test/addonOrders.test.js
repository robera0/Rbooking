import { test, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import { startTestMongo } from "./helpers/testMongo.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserModel } from "../models/user.model.js";
import { AdminProfile } from "../models/adminProfile.model.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { AuditLog } from "../models/auditLog.model.js";
import { AddonOrder } from "../models/addonOrder.model.js";
import { PlatformSetting } from "../models/platformSetting.model.js";
import redisClient from "../config/redis.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";
process.env.API_KEY ||= "test-key";

const { default: SuperAdminRouter } = await import("../routes/superAdmin.routes.js");
const { default: addonRouter } = await import("../routes/addon.routes.js");
const { default: oditClient } = await import("../service/oditClient.service.js");
const { verifyTicket } = await import("../controllers/ticket.controller.js");
const { priceItems } = await import("../utils/addonPricing.js");
const { default: errorHandler } = await import("../errors/errorHandler.js");

let server;
let base;
let mongo;
let seeded;
const models = [Event, TicketModel, UserModel, AdminProfile, UserTicketModel, AuditLog, AddonOrder, PlatformSetting];

before(async () => {
  mongo = await startTestMongo();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth/admin", addonRouter);
  app.use("/api/auth/super_admin", SuperAdminRouter);
  app.use(errorHandler);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/api/auth`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongo.stop();
  await redisClient.quit().catch(() => {});
});

beforeEach(async () => {
  mock.restoreAll();
  await Promise.all(models.map((m) => m.deleteMany({})));
  seeded = await seed();
});

const tokenFor = (user, role) =>
  jwt.sign({ id: String(user._id), email: user.email, role }, process.env.ACCESS_TOKEN_SECRET);

const call = async (method, path, who, body) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: `accessToken=${tokenFor(who.user, who.role)}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  return { status: res.status, body: json };
};

const mockOdit = (receipt) =>
  mock.method(oditClient, "post", async () => ({ data: { receipt } }));
const goodReceipt = (over = {}) => ({
  transactionStatus: "Completed",
  creditedPartyName: "Efoyta Platform",
  settledAmount: "1,500 Birr",
  receiptNo: "RCPT-1",
  ...over,
});

async function seed() {
  const root = await UserModel.create({ email: "root@example.com", password: "x", role: "super_admin" });
  const orgUser = await UserModel.create({ email: "org@example.com", password: "x", role: "admin" });
  const otherUser = await UserModel.create({ email: "other@example.com", password: "x", role: "admin" });
  const org = await AdminProfile.create({
    userId: orgUser._id, firstName: "Org", lastName: "One", email: "org@example.com",
    phone: "+251900000000", organizationName: "Org One",
    paymentMethods: [{ provider: "Telebirr", accountNumber: "0911", receiverName: "Org One" }],
  });
  await AdminProfile.create({
    userId: otherUser._id, firstName: "Oth", lastName: "Er", email: "other@example.com",
    phone: "+251900000001", organizationName: "Other",
  });
  const future = new Date(Date.now() + 7 * 864e5);
  const event = await Event.create({
    type: "generic", name: "Gala Night", adminId: org._id, status: "published",
    dates: { start: { dateTime: future }, end: { dateTime: new Date(future.getTime() + 36e5) } },
    links: { venues: { name: "Hall", city: "Addis Ababa" } },
  });
  await PlatformSetting.create({
    key: "platform",
    addons: {
      wristband: { enabled: true, pricePerUnit: 5 },
      gateStaff: { enabled: true, pricePerPerson: 250 },
      payment: { telebirrPhone: "0922334455", receiverName: "Efoyta Platform" },
    },
  });
  return {
    root: { user: root, role: "super_admin" },
    org: { user: orgUser, role: "admin" },
    other: { user: otherUser, role: "admin" },
    buyer: { user: orgUser, role: "user" },
    orgProfile: org,
    event,
  };
}

const order = (items = [{ type: "wristband", quantity: 100 }, { type: "gate_staff", quantity: 2 }], who = seeded.org, eventId = seeded.event._id) =>
  call("POST", `/admin/events/${eventId}/addon-orders`, who, { items });

// ---- pricing ----
test("prices are computed from settings, ignoring client-sent prices", async () => {
  const res = await call("POST", `/admin/events/${seeded.event._id}/addon-orders`, seeded.org, {
    items: [{ type: "wristband", quantity: 100, unitPrice: 0.01 }, { type: "gate_staff", quantity: 2, subtotal: 1 }],
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.totalAmount, 1000);
  assert.deepEqual(res.body.data.items.map((i) => [i.unitPrice, i.subtotal]), [[5, 500], [250, 500]]);
  assert.equal(res.body.data.status, "pending_payment");
  assert.equal(res.body.data.payTo.receiverName, "Efoyta Platform");
});

test("price snapshot survives later price changes", async () => {
  const created = (await order()).body.data;
  await call("PATCH", "/super_admin/settings/addons", seeded.root, { wristband: { pricePerUnit: 99 } });
  const fetched = await call("GET", `/admin/addon-orders/${created._id}`, seeded.org);
  assert.equal(fetched.body.data.totalAmount, 1000);
});

test("priceItems rejects duplicates, unknown types and bad quantities", () => {
  const addons = { wristband: { enabled: true, pricePerUnit: 1 }, gateStaff: { enabled: true, pricePerPerson: 1 } };
  for (const items of [
    [], null,
    [{ type: "wristband", quantity: 1 }, { type: "wristband", quantity: 2 }],
    [{ type: "banner", quantity: 1 }],
    [{ type: "wristband", quantity: 0 }],
    [{ type: "wristband", quantity: 10001 }],
    [{ type: "wristband", quantity: 1.5 }],
    [{ type: "gate_staff", quantity: 101 }],
    [{ type: "gate_staff", quantity: "5" }],
  ]) {
    assert.throws(() => priceItems(items, addons), (e) => e.statusCode === 400);
  }
  assert.equal(priceItems([{ type: "gate_staff", quantity: 100 }], addons).totalAmount, 100);
});

// ---- creation rules ----
test("a disabled extra cannot be ordered", async () => {
  await call("PATCH", "/super_admin/settings/addons", seeded.root, { wristband: { enabled: false } });
  assert.equal((await order([{ type: "wristband", quantity: 5 }])).status, 400);
});

test("another organizer cannot order for this event", async () => {
  assert.equal((await order(undefined, seeded.other)).status, 403);
});

test("deleted and ended events are rejected", async () => {
  await Event.updateOne({ _id: seeded.event._id }, { deletedAt: new Date() });
  assert.equal((await order()).status, 404);
  await Event.updateOne({ _id: seeded.event._id }, { deletedAt: null, "dates.end.dateTime": new Date(Date.now() - 1000), "dates.start.dateTime": new Date(Date.now() - 36e5) });
  assert.equal((await order()).status, 400);
});

test("buyers (non organizers) are refused by the role guard", async () => {
  assert.equal((await order(undefined, seeded.buyer)).status, 403);
  assert.equal((await call("GET", "/admin/addons/config", seeded.buyer)).status, 403);
});

test("config hides extras until payment details are set", async () => {
  let cfg = (await call("GET", "/admin/addons/config", seeded.org)).body.data;
  assert.equal(cfg.anyAvailable, true);
  assert.equal(cfg.payment.receiverName, "Efoyta Platform");
  await call("PATCH", "/super_admin/settings/addons", seeded.root, { payment: { receiverName: "" } });
  cfg = (await call("GET", "/admin/addons/config", seeded.org)).body.data;
  assert.equal(cfg.anyAvailable, false);
  assert.equal(cfg.payment, null);
  assert.equal((await order()).status, 400);
});

// ---- verify ----
const verify = (id, who = seeded.org) =>
  call("POST", `/admin/addon-orders/${id}/verify`, who, { receiptUrl: "https://transactioninfo.ethiotelecom.et/receipt/ABC" });

test("verify succeeds, marks paid, stores reference and audits", async () => {
  const created = (await order()).body.data;
  mockOdit(goodReceipt({ settledAmount: "1,000 Birr" }));
  const res = await verify(created._id);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.status, "paid");
  assert.equal(res.body.data.referenceId, "RCPT-1");
  assert.deepEqual(res.body.data.statusHistory.map((h) => h.status), ["pending_payment", "paid"]);
  assert.equal(await AuditLog.countDocuments({ action: "addon_order.paid" }), 1);
  assert.equal((await verify(created._id)).status, 400);
});

test("verify rejects name mismatch, amount mismatch, incomplete and missing receipt no", async () => {
  const created = (await order()).body.data;
  for (const [over, text] of [
    [{ settledAmount: "1,000 Birr", creditedPartyName: "Somebody Else" }, /Somebody Else.*Do not pay again/],
    [{ settledAmount: "999 Birr" }, /amount/],
    [{ settledAmount: "1,000 Birr", transactionStatus: "Failed" }, /not completed/],
    [{ settledAmount: "1,000 Birr", receiptNo: "" }, /Receipt number/],
  ]) {
    mockOdit(goodReceipt(over));
    const res = await verify(created._id);
    assert.equal(res.status, 400);
    assert.match(res.body.message, text);
    mock.restoreAll();
  }
  assert.equal((await AddonOrder.findById(created._id)).status, "pending_payment");
});

test("a receipt already used by an add-on order or a ticket is rejected", async () => {
  const a = (await order()).body.data;
  const b = (await order()).body.data;
  mockOdit(goodReceipt({ settledAmount: "1,000 Birr" }));
  assert.equal((await verify(a._id)).status, 200);
  assert.equal((await verify(b._id)).status, 400);

  const c = (await order()).body.data;
  await UserTicketModel.create({
    userId: seeded.org.user._id, ticketId: new TicketModel()._id, orderNo: "ORD-X",
    isVerified: true, quantity: 1, totalAmount: 10, status: "paid", referenceId: "RCPT-T",
  });
  mock.restoreAll();
  mockOdit(goodReceipt({ settledAmount: "1,000 Birr", receiptNo: "RCPT-T" }));
  const res = await verify(c._id);
  assert.equal(res.status, 400);
  assert.match(res.body.message, /already been used/);
});

test("a receipt used for an add-on order cannot pay a ticket", async () => {
  const created = (await order()).body.data;
  mockOdit(goodReceipt({ settledAmount: "1,000 Birr" }));
  await verify(created._id);

  const tier = await TicketModel.create({
    eventId: seeded.event._id, name: "GA", price: 1000, totalQuantity: 10, availableQuantity: 9,
  });
  await AdminProfile.updateOne(
    { _id: seeded.orgProfile._id },
    { paymentMethods: [{ provider: "Telebirr", accountNumber: "0911", receiverName: "Efoyta Platform" }] },
  );
  const ut = await UserTicketModel.create({
    userId: seeded.buyer.user._id, ticketId: tier._id, orderNo: "ORD-1", isVerified: false,
    quantity: 1, totalAmount: 1000, status: "pending",
  });
  const out = {};
  const res = { status(s) { out.status = s; return this; }, json(b) { out.body = b; return this; } };
  await verifyTicket(
    { params: { userTicketId: String(ut._id) }, body: { receiptUrl: "https://transactioninfo.ethiotelecom.et/r/1" }, user: { id: String(seeded.buyer.user._id) } },
    res,
  );
  assert.equal(out.status, 400);
  assert.match(out.body.message, /already been used/);
  assert.equal((await UserTicketModel.findById(ut._id)).status, "pending");
});

test("an organizer cannot verify someone else's order", async () => {
  const created = (await order()).body.data;
  mockOdit(goodReceipt({ settledAmount: "1,000 Birr" }));
  assert.equal((await verify(created._id, seeded.other)).status, 404);
});

// ---- cancel ----
test("cancel works only while pending payment", async () => {
  const a = (await order()).body.data;
  assert.equal((await call("POST", `/admin/addon-orders/${a._id}/cancel`, seeded.org)).body.data.status, "cancelled");
  assert.equal((await call("POST", `/admin/addon-orders/${a._id}/cancel`, seeded.org)).status, 409);
  const b = (await order()).body.data;
  await AddonOrder.updateOne({ _id: b._id }, { status: "paid" });
  assert.equal((await call("POST", `/admin/addon-orders/${b._id}/cancel`, seeded.org)).status, 409);
});

test("organizers see only their own orders, filterable by event", async () => {
  await order();
  assert.equal((await call("GET", "/admin/addon-orders", seeded.org)).body.data.length, 1);
  assert.equal((await call("GET", "/admin/addon-orders", seeded.other)).body.data.length, 0);
  assert.equal((await call("GET", `/admin/addon-orders?eventId=${seeded.event._id}`, seeded.org)).body.data.length, 1);
});

// ---- super admin ----
const setStatus = (id, status, extra = {}) =>
  call("PATCH", `/super_admin/addon-orders/${id}/status`, seeded.root, { status, ...extra });

test("status moves follow the allowed transitions and are audited", async () => {
  const o = (await order()).body.data;
  assert.equal((await setStatus(o._id, "in_progress")).status, 409);
  assert.equal((await setStatus(o._id, "paid", { reference: "MANUAL-1" })).body.data.status, "paid");
  assert.equal((await setStatus(o._id, "delivered")).status, 409);
  assert.equal((await setStatus(o._id, "in_progress")).body.data.status, "in_progress");
  assert.equal((await setStatus(o._id, "cancelled")).status, 409);
  assert.equal((await setStatus(o._id, "delivered")).body.data.status, "delivered");
  assert.equal((await setStatus(o._id, "paid")).status, 409);
  assert.equal(await AuditLog.countDocuments({ action: "addon_order.status" }), 3);
  assert.equal((await setStatus(o._id, "bogus")).status, 400);
});

test("pending and paid orders can be cancelled by the super admin", async () => {
  const a = (await order()).body.data;
  assert.equal((await setStatus(a._id, "cancelled")).body.data.status, "cancelled");
  const b = (await order()).body.data;
  await setStatus(b._id, "paid");
  assert.equal((await setStatus(b._id, "cancelled")).body.data.status, "cancelled");
});

test("manual paid refuses a reference that is already used", async () => {
  const a = (await order()).body.data;
  const b = (await order()).body.data;
  await setStatus(a._id, "paid", { reference: "SAME" });
  assert.equal((await setStatus(b._id, "paid", { reference: "SAME" })).status, 409);
});

test("super admin lists with status filter, event search, pagination and detail", async () => {
  const a = (await order()).body.data;
  await order();
  await setStatus(a._id, "paid");
  const all = await call("GET", "/super_admin/addon-orders?limit=1", seeded.root);
  assert.equal(all.body.meta.total, 2);
  assert.equal(all.body.data.length, 1);
  assert.equal((await call("GET", "/super_admin/addon-orders?status=paid", seeded.root)).body.data.length, 1);
  assert.equal((await call("GET", "/super_admin/addon-orders?search=gala", seeded.root)).body.data.length, 2);
  assert.equal((await call("GET", "/super_admin/addon-orders?search=nothing", seeded.root)).body.data.length, 0);
  const detail = (await call("GET", `/super_admin/addon-orders/${a._id}`, seeded.root)).body.data;
  assert.equal(detail.eventName, "Gala Night");
  assert.equal(detail.organizer.name, "Org One");
});

// ---- settings ----
test("settings update validates input and is included in GET /settings", async () => {
  const bad = [
    { wristband: { pricePerUnit: -1 } },
    { gateStaff: { pricePerPerson: "abc" } },
    { wristband: { enabled: "yes" } },
    { payment: { telebirrPhone: "12345" } },
    {},
  ];
  for (const body of bad) {
    assert.equal((await call("PATCH", "/super_admin/settings/addons", seeded.root, body)).status, 400);
  }
  for (const phone of ["0911223344", "0711223344", "+251911223344", "+251711223344"]) {
    assert.equal((await call("PATCH", "/super_admin/settings/addons", seeded.root, { payment: { telebirrPhone: phone } })).status, 200);
  }
  const ok = await call("PATCH", "/super_admin/settings/addons", seeded.root, {
    wristband: { enabled: true, pricePerUnit: 7.5 }, payment: { receiverName: "  New   Name " },
  });
  assert.equal(ok.body.data.wristband.pricePerUnit, 7.5);
  assert.equal(ok.body.data.payment.receiverName, "New Name");
  const settings = await call("GET", "/super_admin/settings", seeded.root);
  assert.equal(settings.body.data.addons.wristband.pricePerUnit, 7.5);
  assert.ok(await AuditLog.countDocuments({ action: "settings.addons_update" }));
});

test("existing settings documents without addons get defaults", async () => {
  await PlatformSetting.collection.deleteMany({});
  await PlatformSetting.collection.insertOne({ key: "platform", commissionRate: 0.1 });
  const settings = await call("GET", "/super_admin/settings", seeded.root);
  assert.deepEqual(settings.body.data.addons.wristband, { enabled: false, pricePerUnit: 0 });
  assert.equal(settings.body.data.addons.payment.telebirrPhone, "");
});

test("only super admins can change add-on settings or move orders", async () => {
  assert.equal((await call("PATCH", "/super_admin/settings/addons", seeded.org, { wristband: { enabled: true } })).status, 403);
  assert.equal((await call("GET", "/super_admin/addon-orders", seeded.org)).status, 403);
});

// ---- packages ----
const catalog = [
  {
    kind: "wristband",
    name: "Printed wristband",
    badge: "Popular",
    pricing: { mode: "per_unit", unitPrice: 15, tiers: [{ minQuantity: 100, unitPrice: 12 }] },
  },
  { kind: "wristband", name: "Pack of 100", pricing: { mode: "bundle", bundleQuantity: 100, bundlePrice: 1000 } },
  { kind: "gate_staff", name: "2-for-1 gate staff", pricing: { mode: "bundle", bundleQuantity: 2, bundlePrice: 250 } },
  { kind: "gate_staff", name: "Hidden", enabled: false, pricing: { mode: "per_unit", unitPrice: 1 } },
];
const savePackages = (packages, who = seeded.root) =>
  call("PATCH", "/super_admin/settings/addons", who, { packages });

test("before any package is saved, the old prices show as packages", async () => {
  const { data } = (await call("GET", "/admin/addons/config", seeded.org)).body;
  assert.deepEqual(
    data.packages.map((p) => [p.id, p.name, p.pricing.unitPrice, p.available]),
    [["legacy-wristband", "Wristband", 5, true], ["legacy-gate-staff", "Gate staff", 250, true]],
  );
});

test("the super admin saves several types of each, and organizers see the ones switched on", async () => {
  const saved = await savePackages(catalog);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.data.packages.length, 4);
  const settings = await call("GET", "/super_admin/settings", seeded.root);
  assert.match(JSON.stringify(settings.body), /Pack of 100/);

  const { data } = (await call("GET", "/admin/addons/config", seeded.org)).body;
  assert.deepEqual(data.packages.map((p) => p.name), ["Printed wristband", "Pack of 100", "2-for-1 gate staff"]);
  assert.equal(data.packages[0].priceSummary, "ETB 15 each, ETB 12 from 100");
  assert.equal(data.packages[1].priceSummary, "100 for ETB 1,000");
  assert.equal(data.anyAvailable, true);
  // Old pages still get one price per kind; a kind sold only as packs has none.
  assert.deepEqual(data.extras.map((e) => [e.type, e.available, e.unitPrice]), [
    ["wristband", true, 15],
    ["gate_staff", false, 0],
  ]);
});

test("an order mixes packages and keeps a copy of what was bought", async () => {
  const ids = (await savePackages(catalog)).body.data.packages.map((p) => p.id);
  const res = await order([
    { packageId: ids[0], quantity: 100, unitPrice: 0 },
    { packageId: ids[1], quantity: 2 },
    { packageId: ids[2], quantity: 3 },
  ]);
  assert.equal(res.status, 201);
  assert.equal(res.body.data.totalAmount, 1200 + 2000 + 750);
  assert.deepEqual(res.body.data.items.map((i) => [i.packageName, i.quantity, i.units]), [
    ["Printed wristband", 100, 100],
    ["Pack of 100", 2, 200],
    ["2-for-1 gate staff", 3, 6],
  ]);

  // Deleting every package leaves the order as it was.
  await savePackages([]);
  const kept = await call("GET", `/admin/addon-orders/${res.body.data._id}`, seeded.org);
  assert.equal(kept.body.data.items[1].packageName, "Pack of 100");
  const admin = await call("GET", `/super_admin/addon-orders/${res.body.data._id}`, seeded.root);
  assert.equal(admin.body.data.items[2].units, 6);
  const after = (await call("GET", "/admin/addons/config", seeded.org)).body.data;
  assert.deepEqual([after.packages, after.anyAvailable], [[], false]);
});

test("editing a package keeps its id, and a switched-off one cannot be ordered", async () => {
  const packages = (await savePackages(catalog)).body.data.packages;
  const edited = packages.map((p, i) => (i === 0 ? { ...p, name: "Renamed", enabled: false } : p));
  const again = (await savePackages(edited)).body.data.packages;
  assert.equal(again[0].id, packages[0].id);
  const res = await order([{ packageId: packages[0].id, quantity: 1 }]);
  assert.equal(res.status, 400);
  assert.match(res.body.message, /no longer available/i);
});

test("a bad package is refused with a reason and nothing changes", async () => {
  await savePackages(catalog);
  const res = await savePackages([{ kind: "wristband", name: "", pricing: { mode: "per_unit", unitPrice: 1 } }]);
  assert.equal(res.status, 400);
  assert.match(res.body.message, /name is required/i);
  const { data } = (await call("GET", "/admin/addons/config", seeded.org)).body;
  assert.equal(data.packages.length, 3);
});

test("only the super admin can change packages", async () => {
  assert.equal((await savePackages(catalog, seeded.org)).status, 403);
});

test("orders made before packages still load", async () => {
  const old = await AddonOrder.create({
    eventId: seeded.event._id,
    adminId: seeded.orgProfile._id,
    items: [{ type: "wristband", quantity: 10, unitPrice: 5, subtotal: 50 }],
    totalAmount: 50,
  });
  const res = await call("GET", `/admin/addon-orders/${old._id}`, seeded.org);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.items[0].packageName, undefined);
});
