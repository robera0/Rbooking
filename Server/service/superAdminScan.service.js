import { gateProblem } from "../utils/eventAccess.js";
import { getLimits } from "./platformLimits.service.js";
import AppError from "../errors/AppError.js";
import { UserTicketModel } from "../models/userTicket.model.js";
import { Event } from "../models/events.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { UserModel } from "../models/user.model.js";
import { ProfileModel } from "../models/profile.model.js";
import { checkInSeat, parseSeatToken } from "./ticketSeats.service.js";
import { buyerName } from "./scanDetails.service.js";
import { checkInInvitation, InvitationError } from "./invitation.service.js";

// An AppError so the shared error handler turns it into the right HTTP status.
export class ScanError extends AppError {
  constructor(status, message) {
    super(message, status);
  }
}

// Builds the same answer for a fresh check-in and a repeat scan: which event
// the ticket is for, when it starts and who holds it.
async function describe(userTicket, outcome) {
  const [tier, user, profile] = await Promise.all([
    TicketModel.findById(userTicket.ticketId).lean(),
    UserModel.findById(userTicket.userId).lean(),
    ProfileModel.findOne({ userId: userTicket.userId }).lean(),
  ]);
  const event = tier ? await Event.findById(tier.eventId).lean() : null;

  return {
    outcome,
    scannedAt: userTicket.checked.checkedInAt,
    ticket: {
      userTicketId: userTicket._id,
      orderNo: userTicket.orderNo,
      name: tier?.name ?? userTicket.ticketType ?? "Ticket",
      quantity: userTicket.quantity,
      // The whole order, even when one person of a group is entering.
      amount: userTicket.totalAmount ?? 0,
    },
    event: {
      id: event?._id ?? null,
      name: event?.name ?? "Unknown event",
      startsAt: event?.dates?.start?.dateTime ?? null,
      timezone: event?.dates?.timezone ?? null,
    },
    holder: {
      name:
        userTicket.channel === "door"
          ? await buyerName(userTicket)
          : profile?.fullName || user?.email || "Unknown",
      email: user?.email ?? null,
    },
  };
}

// A guest invitation, answered in the same shape as a ticket. Returns null
// when the code is not an invitation.
async function scanInvitation(token, scannerId, eventId) {
  let result;
  try {
    result = await checkInInvitation(token, scannerId, { allEvents: true, eventId });
  } catch (error) {
    if (error instanceof InvitationError) throw new ScanError(error.status, error.message);
    throw error;
  }
  if (!result) return null;
  if (result.status === "invalid") throw new ScanError(403, "Invitation is not valid");

  const { invitation } = result;
  const event = await Event.findById(invitation.eventId).select("name dates").lean();
  return {
    type: "invitation",
    outcome: result.status === "ok" ? "checked_in" : "already_scanned",
    scannedAt: invitation.checkedInAt,
    ticket: { userTicketId: null, orderNo: token, name: "Invitation", quantity: 1 },
    event: {
      id: invitation.eventId,
      name: event?.name ?? result.eventName ?? "Unknown event",
      startsAt: event?.dates?.start?.dateTime ?? null,
      timezone: event?.dates?.timezone ?? null,
    },
    holder: {
      name: invitation.guestName || "Guest",
      email: invitation.email || null,
    },
  };
}

// Checks any paid ticket in, whichever event it belongs to. The update is
// atomic, so two scanners racing on one code can't both get "checked in".
// `eventId` (optional) is the scanner's event scope: a ticket for a different
// event is refused before anything is written. `knownEventOnly` also refuses a
// ticket whose event can no longer be told (its ticket type was deleted).
export async function scanAnyTicket(token, scannerId, eventId = null, { knownEventOnly = false } = {}) {
  if (typeof token !== "string" || token.trim() === "") {
    throw new ScanError(400, "Invalid QR code.");
  }
  const seatScan = parseSeatToken(token);
  const orderNo = seatScan?.orderNo ?? token.trim();

  if (!seatScan) {
    const invited = await scanInvitation(orderNo, scannerId, eventId);
    if (invited) return invited;
  }

  const scoped = await UserTicketModel.findOne({ orderNo })
    .populate({ path: "ticketId", select: "eventId" })
    .lean();
  if (eventId) {
    if (
      scoped?.ticketId?.eventId &&
      String(scoped.ticketId.eventId) !== String(eventId)
    ) {
      throw new ScanError(403, "Ticket belongs to a different event.");
    }
    if (knownEventOnly && scoped && !scoped.ticketId?.eventId) {
      throw new ScanError(403, "This ticket's event could not be found. Please ask Paysso.");
    }
  }

  if (scoped?.ticketId?.eventId) {
    const event = await Event.findById(scoped.ticketId.eventId).select("status dates deletedAt").lean();
    const closed = gateProblem(event, Date.now(), (await getLimits()).gateGraceHours);
    if (closed) throw new ScanError(409, closed);
  }

  if (seatScan) {
    const { result, order } = await checkInSeat(seatScan, scannerId);
    if (result === "not_found") throw new ScanError(404, "Ticket not found.");
    if (result === "not_valid") {
      throw new ScanError(403, `Ticket cannot be checked in (status: ${order.status}).`);
    }
    const answer = await describe(
      order,
      result === "ok" ? "checked_in" : "already_scanned",
    );
    const seatAt = order.seatCheckIns?.find((s) => s.seat === seatScan.seat)?.at;
    return {
      ...answer,
      scannedAt: seatAt ?? answer.scannedAt,
      ticket: { ...answer.ticket, quantity: 1 },
    };
  }

  const checkedIn = await UserTicketModel.findOneAndUpdate(
    {
      orderNo,
      status: "paid",
      isVerified: true,
      "checked.checkedIn": false,
    },
    {
      $set: {
        "checked.checkedIn": true,
        "checked.checkedInAt": new Date(),
        "checked.checkedInBy": scannerId,
      },
    },
    { new: true },
  );
  if (checkedIn) {
    // Some of the group may already be inside on their own seat QRs.
    const answer = await describe(checkedIn, "checked_in");
    const admit = checkedIn.quantity - (checkedIn.seatCheckIns?.length ?? 0);
    return { ...answer, ticket: { ...answer.ticket, quantity: admit } };
  }

  const existing = await UserTicketModel.findOne({ orderNo });
  if (!existing) throw new ScanError(404, "Ticket not found.");
  if (existing.checked?.checkedIn) return describe(existing, "already_scanned");
  throw new ScanError(
    403,
    `Ticket cannot be checked in (status: ${existing.status}).`,
  );
}
