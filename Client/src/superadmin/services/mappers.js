// Pure translations from the console API into what the screens draw.
import { SCAN_STATUS } from "../constants.js";

export const toPendingTicket = (order) => ({
  id: order.id,
  adminId: order.organizer?.id,
  reference: order.orderNo,
  buyerName: order.buyer?.name || "",
  buyerPhone: order.buyer?.phone || "",
  eventName: order.event?.name || "",
  ticketType: order.tier?.name || "Ticket",
  quantity: order.quantity,
  amount: order.amount,
  boughtAt: order.purchasedAt,
  expiresAt: order.expiresAt,
  issue: null,
});

export const stillPayable = (ticket, now = Date.now()) =>
  !ticket.expiresAt || new Date(ticket.expiresAt).getTime() > now;

export const toAdminRevenue = (organizer) => ({
  id: organizer.id,
  name: organizer.organizationName,
  email: organizer.email,
  avatar: organizer.avatarUrl,
  eventsCount: organizer.events,
  ticketsSold: organizer.ticketsSold,
  revenue: organizer.gross,
});

export const toUser = (user) => ({
  id: user.id,
  fullName: user.fullName,
  phone: user.phone,
  email: user.email,
  city: "",
  avatar: "",
  role: user.role,
  joinedAt: user.joinedAt,
  ticketsBought: user.orders,
  totalSpent: user.spend,
});

/** The order number inside a scanned QR, or the typed code as it is. */
export const tokenFromCode = (code) => {
  const text = String(code ?? "").trim();
  try {
    const parsed = JSON.parse(text);
    return String(parsed?.token ?? "").trim() || text;
  } catch {
    return text;
  }
};

export const toScanResult = (body, scannedAt) => {
  const used = body.outcome === "already_scanned";
  return {
    status: used ? SCAN_STATUS.used : SCAN_STATUS.valid,
    ticket: {
      code: body.ticket?.orderNo,
      eventId: body.event?.id,
      eventName: body.event?.name,
      buyerName: body.holder?.name,
      ticketType:
        body.type === "invitation"
          ? "Guest invitation"
          : `${body.ticket?.name} × ${body.ticket?.quantity}`,
      usedAt: used ? body.scannedAt : null,
      amount: body.ticket?.amount ?? null,
    },
    reason: used
      ? `${body.type === "invitation" ? "Invitation" : "Ticket"} was already scanned`
      : null,
    scannedAt,
  };
};

export const toEventCard = (event) => ({
  id: event.id,
  _id: event.id,
  name: event.name,
  status: event.status,
  type: event.type,
  poster: event.poster,
  image: event.poster,
  imageUrl: event.poster,
  adminId: { _id: event.organizer?.id, organizationName: event.organizer?.name },
  adminName: event.organizer?.name,
  date: event.startAt,
  dates: { start: { dateTime: event.startAt } },
  links: { venues: { name: event.venue, city: event.city } },
  sold: event.sold,
  total: event.capacity,
  revenue: event.gross,
});
