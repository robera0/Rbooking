// Finds the receipt links buyers tried on their orders, from the verification
// failure log, so a super admin can look at them without asking the buyer.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import mongoose from "mongoose";
import { logDirectory } from "../utils/logger.js";

const MAX_ORDERS = 50;
const MAX_PER_ORDER = 5;
const FILE = "ticket-verification-failures.log";

export async function receiptAttemptsFor(orderIds = []) {
  const ids = [...new Set(orderIds.map(String))]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .slice(0, MAX_ORDERS);
  const result = Object.fromEntries(ids.map((id) => [id, []]));
  const file = path.join(logDirectory(), FILE);
  if (!ids.length || !fs.existsSync(file)) return result;

  const wanted = new Set(ids);
  const lines = readline.createInterface({
    input: fs.createReadStream(file),
    crlfDelay: Infinity,
  });
  for await (const line of lines) {
    if (!line) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const id = entry?.ticket?.userTicketId;
    if (!id || !wanted.has(String(id))) continue;
    result[String(id)].push({
      time: entry.time,
      reason: entry.reason || "",
      message: entry.message || "",
      receiptUrl: typeof entry.receiptUrl === "string" ? entry.receiptUrl : "",
      receiver: entry.details?.receiptReceiver || "",
    });
  }

  for (const id of ids) {
    result[id] = result[id]
      .sort((a, b) => String(b.time).localeCompare(String(a.time)))
      .slice(0, MAX_PER_ORDER);
  }
  return result;
}
