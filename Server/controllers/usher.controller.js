// The gate staff site: sign in, my events, scan, door sale. Nothing else.
import AppError from "../errors/AppError.js";
import catchAsync from "../errors/catchAsync.js";
import { recordAudit } from "../service/audit.service.js";
import { DoorSaleError, sellAtDoor } from "../service/doorSale.service.js";
import { recordRefusedScan, recordScan } from "../service/scanRecord.service.js";
import { scanAnyTicket } from "../service/superAdminScan.service.js";
import { gateProgress, holderName, usherEvent, usherEvents } from "../service/usherGate.service.js";
import { endUsherSession, signInUsher } from "../service/usherSession.service.js";

const publicUsher = ({ name, username }) => ({ name, username });

export const login = catchAsync(async (req, res) => {
  const { token, usher } = await signInUsher(req.body ?? {});
  req.user = { id: String(usher._id), role: "usher", email: usher.username };
  await recordAudit({ req, action: "usher.login", entityType: "usher", entityId: usher._id, message: `${usher.name} signed in at the gate` });
  res.json({ success: true, token, usher: publicUsher(usher), events: await usherEvents(usher) });
});

export const me = catchAsync(async (req, res) => {
  res.json({ success: true, usher: publicUsher(req.usher), events: await usherEvents(req.usher) });
});

export const logout = catchAsync(async (req, res) => {
  await endUsherSession(req.usher.sessionId);
  res.json({ success: true });
});

export const progress = catchAsync(async (req, res) => {
  const event = await usherEvent(req.usher, req.params.eventId);
  res.json({ success: true, ...(await gateProgress(req.usher, event)) });
});

export const scan = catchAsync(async (req, res) => {
  const event = await usherEvent(req.usher, req.params.eventId);
  const token = req.body?.token;
  let result;
  try {
    result = await scanAnyTicket(token, req.user.id, String(event._id), { knownEventOnly: true });
  } catch (error) {
    await recordRefusedScan(req, { token, reason: error.message, event });
    throw error;
  }
  await recordScan(req, result);
  const { outcome, type, scannedAt, ticket, holder } = result;
  res.json({
    success: true,
    outcome,
    type: type ?? "ticket",
    scannedAt,
    ticket: { name: ticket.name, quantity: ticket.quantity, orderNo: ticket.orderNo, amount: ticket.amount ?? 0 },
    holder: holderName(holder.name),
  });
});

const doorSaleProblem = (error) =>
  error instanceof DoorSaleError ? new AppError(error.message, error.status) : error;

export const doorSale = catchAsync(async (req, res) => {
  const event = await usherEvent(req.usher, req.params.eventId);
  let sale;
  try {
    sale = await sellAtDoor({
      staffUserId: req.user.id,
      ticketId: req.body?.ticketId,
      receiptInput: req.body?.receipt,
      onlyEventId: String(event._id),
    });
  } catch (error) {
    throw doorSaleProblem(error);
  }
  await recordAudit({
    req,
    action: "order.door_sale",
    entityType: "order",
    entityId: sale.orderNo,
    message: `Door sale ${sale.orderNo}: ${sale.quantity} x ${sale.ticketName} for ${sale.eventName}`,
    metadata: { total: sale.total, receiptNo: sale.receiptNo },
  });
  res.status(201).json({ success: true, sale });
});
