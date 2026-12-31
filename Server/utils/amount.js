// Receipts print money as text: "1,400 Birr", "1,400.50 Birr". parseFloat stops
// at the comma and reads that as 1, which made every ticket of 1,000 ETB or more
// fail verification with "Invalid amount. Expected 1400, but receipt shows 1,400 Birr".
export function parseAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value !== "string") return NaN;

  const cleaned = value.replace(/birr|etb/gi, "").replace(/[,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : NaN;
}

// Equal to the cent, so 0.1 * 3 still matches "0.30 Birr".
export function amountsMatch(receiptAmount, expectedAmount) {
  const received = parseAmount(receiptAmount);
  const expected = parseAmount(expectedAmount);
  if (Number.isNaN(received) || Number.isNaN(expected)) return false;
  return Math.round(received * 100) === Math.round(expected * 100);
}

// Prices like 799 or 2,397 are easy to round up when sending money, so a buyer
// who sends the next full 100 (800, 2,400) is accepted if it is at most this
// many birr above the price.
const MAX_ROUND_UP_BIRR = 5;

// Exact match, or the price rounded up to the next 100 (never down, never more).
export function amountPaidMatches(receiptAmount, expectedAmount, maxRoundUp = MAX_ROUND_UP_BIRR) {
  if (amountsMatch(receiptAmount, expectedAmount)) return true;

  const received = parseAmount(receiptAmount);
  const expected = parseAmount(expectedAmount);
  if (Number.isNaN(received) || Number.isNaN(expected)) return false;
  if (!Number.isInteger(received) || !Number.isInteger(expected)) return false;
  if (expected <= 0) return false;

  const roundedUp = Math.ceil(expected / 100) * 100;
  return received === roundedUp && received - expected <= maxRoundUp;
}
