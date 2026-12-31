// The same numbers as CSV files, for spreadsheets.
import AppError from "../errors/AppError.js";
import { summary } from "./insightSummary.service.js";
import { sources } from "./insightSources.service.js";
import { pages } from "./insightPagesReport.service.js";
import { events, searches } from "./insightEvents.service.js";

// A spreadsheet runs a cell starting with these as a formula.
export function csvCell(value) {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const toCsv = (columns, rows) =>
  [columns, ...rows.map((row) => columns.map((c) => row[c]))].map((line) => line.map(csvCell).join(",")).join("\r\n");

const TABLES = {
  daily: {
    columns: ["day", "visits", "visitors", "views", "bounceRate", "orders", "paidOrders", "revenue"],
    rows: async (f) => (await summary(f)).series,
  },
  sources: {
    columns: ["type", "name", "visits", "eventViews", "ordersStarted", "paidOrders", "revenue", "conversion", "bounceRate"],
    rows: async (f) => {
      const data = await sources(f);
      return ["channels", "campaigns", "referrers", "refs"].flatMap((type) => data[type].map((row) => ({ type, ...row })));
    },
  },
  events: {
    columns: ["eventId", "name", "views", "visits", "ordersStarted", "paidOrders", "revenue", "viewToPaid", "shares", "saves"],
    rows: async (f) => (await events(f)).events,
  },
  pages: {
    columns: ["page", "views", "visits", "entries", "bounceRate", "exits", "exitRate", "avgActiveSeconds", "scrollHalf", "clicks", "dead", "rage", "lcpMs"],
    rows: async (f) => (await pages(f)).pages,
  },
  searches: { columns: ["term", "times", "noResults"], rows: async (f) => (await searches(f)).searches },
};

export async function exportCsv(filters, table) {
  if (!Object.hasOwn(TABLES, table)) throw new AppError("Unknown table", 400);
  const { columns, rows } = TABLES[table];
  // The mark at the start makes Excel read Amharic correctly.
  return `\uFEFF${toCsv(columns, await rows(filters))}`;
}
