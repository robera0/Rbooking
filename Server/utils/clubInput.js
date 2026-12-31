// What a club may save about its accounts and opening nights. Shared by signup
// and the settings page so both accept the same things.
import AppError from "../errors/AppError.js";

const PROVIDERS = ["Telebirr", "CBE"];
const fail = (message) => new AppError(message, 400);
const text = (value, max) => String(value ?? "").trim().slice(0, max);

export function cleanMethods(methods) {
  if (!Array.isArray(methods) || methods.length > 10) throw fail("Invalid payment accounts");
  return methods.map((m) => {
    const provider = PROVIDERS.find((p) => p === m?.provider);
    const accountNumber = text(m?.accountNumber, 30).replace(/\s+/g, "");
    const receiverName = text(m?.receiverName, 80);
    if (!provider || !/^\d{7,20}$/.test(accountNumber) || !receiverName) {
      throw fail("Each account needs a bank, a number and the holder's name");
    }
    return { provider, accountNumber, receiverName };
  });
}

export function cleanHours(hours) {
  if (!Array.isArray(hours) || hours.length > 7) throw fail("Invalid opening hours");
  const time = (v) => (/^\d{2}:\d{2}$/.test(v) ? v : "");
  return hours.map((h) => {
    const day = Number(h?.day);
    if (!Number.isInteger(day) || day < 0 || day > 6) throw fail("Invalid opening hours");
    return { day, isOpen: h.isOpen !== false, opensAt: time(h.opensAt), closesAt: time(h.closesAt) };
  });
}

export function cleanHold(value) {
  const hold = Number(value);
  if (!(Number.isInteger(hold) && hold >= 5 && hold <= 180)) throw fail("Hold time is 5 to 180 minutes");
  return hold;
}
