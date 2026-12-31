import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.API_KEY ||= "test";
const { getOverview, getRevenue, getRevenueByOrganizer, listOrganizers, getOrganizerDetail } = await import("../service/superAdminConsole.service.js");
const { default: redisClient } = await import("../config/redis.js");
await import("../models/comment.model.js");
const { GenericEvent } = await import("../models/events.model.js");
const { TicketModel } = await import("../models/ticket.model.js");
const { UserTicketModel } = await import("../models/userTicket.model.js");
const { AdminProfile } = await import("../models/adminProfile.model.js");
const { Payout } = await import("../models/payout.model.js");

let mongo;
let profile;
const range = { from: new Date(Date.now() - 86400e3), to: new Date(Date.now() + 86400e3) };

before(async () => {
  mongo = await startTestMongo();
  profile = await AdminProfile.create({ userId: new mongoose.Types.ObjectId(), firstName: "A", lastName: "B", phone: "0900000000", email: "o@x.test", organizationName: "Org", commissionRate: 0.2 });
  const event = await GenericEvent.create({ adminId: profile._id, name: "E", status: "published", links: { venues: { name: "Hall" } } });
  const tier = await TicketModel.create({ eventId: event._id, name: "R", price: 1000, totalQuantity: 100, availableQuantity: 90 });
  const order = (no, extra) => UserTicketModel.create({ userId: new mongoose.Types.ObjectId(), ticketId: tier._id, orderNo: no, quantity: 1, totalAmount: 1000, isVerified: true, status: "paid", ...extra });
  await order("ORD-1");
  await order("ORD-2");
  await order("ORD-3", { status: "refunded", refundAmount: 1000, refundedAt: new Date() });
  // Paid when the rate was 5%: a later change must not rewrite it.
  await order("ORD-4", { commissionRate: 0.05 });
  await Payout.create({ organizerId: profile._id, amount: 500 });
});
after(async () => { redisClient.disconnect?.(); await mongo.stop(); });

// sold 4000, refunded 1000, commission 200 + 200 + 50, owed 2550 - 500 paid
test("every money screen gives the same figures", async () => {
  const overview = (await getOverview(range)).kpis.revenue;
  const revenue = await getRevenue(range);
  const [byOrganizer] = await getRevenueByOrganizer(range);
  const [listed] = (await listOrganizers({ page: 1, limit: 10 })).rows;
  const detail = (await getOrganizerDetail(profile._id)).stats;
  for (const figures of [overview, revenue, byOrganizer, listed, detail]) {
    assert.equal(figures.gross, 4000);
    assert.equal(figures.refunded, 1000);
    assert.equal(figures.commission, 450);
  }
  assert.equal(overview.payoutDue, 2050);
  assert.equal(revenue.payoutDue, 2050);
  assert.equal(byOrganizer.balance, 2050);
  assert.equal(listed.balance, 2050);
  assert.equal(detail.balance, 2050);
});

test("money owed does not change with the date range looked at", async () => {
  const past = { from: new Date(0), to: new Date(1000) };
  assert.equal((await getRevenue(past)).gross, 0);
  assert.equal((await getRevenue(past)).payoutDue, 2050);
});

test("the organizer's own dashboard uses their rate and their buyers", async () => {
  const { get_dashboard_stats } = await import("../controllers/analytics.controller.js");
  const body = await new Promise((resolve, reject) => {
    const res = { status() { return this; }, json: resolve };
    get_dashboard_stats({ user: { id: String(profile.userId) } }, res, reject);
  });
  assert.equal(body.data.revenue.totalEarnings, 3000);
  assert.equal(body.data.revenue.platformCommission, 450);
  assert.equal(body.data.users.total, 3);
});
