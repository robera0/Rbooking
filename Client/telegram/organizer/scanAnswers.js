// Reads a ticket QR and the server's answer to a gate scan. Three outcomes
// only: admit, refused, or unknown (nothing may be assumed).

/** The website's ticket, seat and invitation QR codes all have this shape. */
export function readQr(text) {
  try {
    const { userTicketId, token } = JSON.parse(text) ?? {};
    return userTicketId && token ? { userTicketId, token } : null;
  } catch {
    return null;
  }
}

const person = (scan) =>
  scan && {
    name: scan.buyer,
    ticketName: scan.ticketName,
    count: scan.quantity,
    total: scan.orderQuantity,
    orderNo: scan.orderNo,
    amount: scan.amount,
  };

export function outcomeFromSuccess(data) {
  if (data?.success !== true) return { kind: "unknown" };
  const base = { kind: "admit", message: data.message ?? "" };
  if (data.invitation) {
    const { guestName, eventName } = data.invitation;
    return { ...base, invitation: true, name: guestName, eventName, count: 1, total: 1 };
  }
  return { ...base, count: data.userTicket?.quantity, ...person(data.scan) };
}

// A 4xx that carries a sentence is the server saying no. A lost session or a
// busy server says nothing about the ticket.
const isRefusal = (status, message) => status >= 400 && status < 500 && ![401, 408, 429].includes(status) && Boolean(message);

export function outcomeFromError(error) {
  const { status, body } = error ?? {};
  if (!isRefusal(status, body?.message)) return { kind: "unknown", signedOut: status === 401 };
  return {
    kind: "refused",
    message: body.message,
    // Only for "already used": who it was and when they went in.
    ...person(body.scan),
    ...(body.guestName && { name: body.guestName, invitation: true }),
    ...(body.scannedAt && { scannedAt: body.scannedAt }),
  };
}
