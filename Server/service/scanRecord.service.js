// Keeps every scan, let in or refused, with who scanned it.
import { ScanLog } from "../models/scanLog.model.js";
import { recordAudit } from "./audit.service.js";

const scannerOf = (req) => ({ scannerId: req.user.id, scannerEmail: req.user.email || "" });

// The person at the gate already has the answer; a failed note must not change it.
const quietly = async (work) => {
  try {
    await work();
  } catch (error) {
    console.error("[scan] could not record scan", error.message);
  }
};

export const recordScan = (req, result) =>
  quietly(async () => {
    const first = result.outcome === "checked_in";
    const { ticket, event, holder } = result;
    await ScanLog.create({
      ...scannerOf(req),
      orderId: ticket?.userTicketId || null,
      orderNo: ticket?.orderNo || "",
      eventId: event?.id || null,
      eventName: event?.name || "",
      buyerName: holder?.name || "",
      tierName: ticket?.name || "",
      result: first ? "checked_in" : "already_scanned",
    });
    await recordAudit({
      req,
      action: "ticket.scan",
      entityType: "order",
      entityId: ticket?.userTicketId || ticket?.orderNo || "",
      message: `${first ? "Checked in" : "Repeat scan"}: ${ticket?.orderNo} · ${event?.name}`,
      metadata: { outcome: result.outcome },
    });
  });

export const recordRefusedScan = (req, { token, reason, event = null }) =>
  quietly(() =>
    ScanLog.create({
      ...scannerOf(req),
      orderNo: typeof token === "string" ? token.trim().slice(0, 120) : "",
      eventId: event?._id ?? null,
      eventName: event?.name ?? "",
      result: "invalid",
      reason,
    }),
  );
