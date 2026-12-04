// Live calls for the super admin console.
import { SCAN_STATUS } from "../constants";
import {
  stillPayable,
  toAdminRevenue,
  toEventCard,
  tokenFromCode,
  toPendingTicket,
  toScanResult,
  toUser,
} from "./mappers";

const BASE = `${import.meta.env.VITE_API_URL || ""}/api/auth/super_admin`;
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

async function request(path, { method = "GET", body } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(json?.message || "Something went wrong. Please try again.");
  }
  return json;
}

// Reads a paginated list to the end (bounded, so it cannot run away).
async function allPages(path) {
  const joiner = path.includes("?") ? "&" : "?";
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const json = await request(`${path}${joiner}page=${page}&limit=${PAGE_SIZE}`);
    rows.push(...(json.data || []));
    if (page >= (json.meta?.pages ?? 1)) break;
  }
  return rows;
}

export async function getEvents() {
  const events = (await allPages("/events")).map(toEventCard);
  return { events, total: events.length };
}

/* ── GET /api/superadmin/admins ── */
export async function getAdmins() {
  const response = await fetch(
    `${import.meta.env.VITE_API_URL || ""}/api/auth/super_admin/all_admins`,
    {
      credentials: "include",
    },
  );

  if (!response.ok) {
    throw new Error("Failed to fetch events");
  }

  const data = await response.json();
  const admins = data.admins || [];

  return { admins, total: admins.length };
}

export async function getOrganizerRevenue() {
  const admins = (await allPages("/organizers")).map(toAdminRevenue);
  return { admins, total: admins.length };
}

export async function getPendingTickets() {
  const tickets = (await allPages("/orders?status=pending"))
    .map(toPendingTicket)
    .filter((ticket) => stillPayable(ticket));
  return { tickets, total: tickets.length };
}

export async function getUsers() {
  const users = (await allPages("/users")).map(toUser);
  return { users, total: users.length };
}

export async function validateTicket(code, eventId = null) {
  const scannedAt = new Date().toISOString();
  try {
    const body = await request("/scan", {
      method: "POST",
      body: { token: tokenFromCode(code), ...(eventId && { eventId }) },
    });
    return toScanResult(body, scannedAt);
  } catch (error) {
    return { status: SCAN_STATUS.invalid, ticket: null, reason: error.message, scannedAt };
  }
}

/** Marks a pending order paid: the ticket becomes usable at the gate. */
export async function approveTicket(id) {
  await request(`/orders/${id}/mark-paid`, { method: "POST", body: { note: "Approved in console" } });
  return { success: true };
}

/** Cancels a pending order and puts its seats back on sale. */
export async function rejectTicket(id, reason = "payment_not_verified") {
  await request(`/orders/${id}/cancel`, { method: "POST", body: { reason } });
  return { success: true };
}
