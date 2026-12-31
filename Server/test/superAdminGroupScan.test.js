import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { startTestMongo } from "./helpers/testMongo.js";

process.env.ACCESS_TOKEN_SECRET ||= "test-secret";

const { UserTicketModel } = await import("../models/userTicket.model.js");
const { scanAnyTicket } = await import("../service/superAdminScan.service.js");
const { makeSeatToken } = await import("../service/ticketSeats.service.js");

let mongo;
before(async () => {
  mongo = await startTestMongo();
});
after(async () => {
  await mongo.stop();
});

test("after one entered separately, the group QR admits only the rest", async () => {
  await UserTicketModel.create({ userId: new mongoose.Types.ObjectId(), ticketId: new mongoose.Types.ObjectId(), orderNo: "ORD-group", quantity: 3, totalAmount: 3, isVerified: true, status: "paid" });
  const scanner = new mongoose.Types.ObjectId();
  assert.equal((await scanAnyTicket(makeSeatToken("ORD-group", 1), scanner)).ticket.quantity, 1);
  assert.equal((await scanAnyTicket("ORD-group", scanner)).ticket.quantity, 2);
});
