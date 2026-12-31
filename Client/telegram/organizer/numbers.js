// Figures shown on the sales screen, taken only from the server's answer.
import { tx } from "../../src/i18n/index.js";

export const money = (amount) => tx("{price} Birr", { price: Number(amount ?? 0).toLocaleString("en-US") });

export const percent = (part, whole) =>
  whole > 0 && part > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;

export const salesSummary = ({ totals, byTicketType }) => ({
  sold: totals.tickets,
  capacity: byTicketType.reduce((sum, type) => sum + (type.capacity ?? 0), 0),
  money: totals.netRevenue,
  refunded: totals.refunded ?? 0,
  // Shown only when the API sends it.
  checkedIn: Number.isFinite(totals.checkedIn) ? totals.checkedIn : null,
});
