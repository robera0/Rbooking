// What the mini app may send about an organizer. Strings only, so an object can
// never reach a database query or a stored field.
import AppError from "../errors/AppError.js";
import { normalizeEthiopianPhone } from "./phone.js";

const NAME = { min: 2, max: 80 };
const HOLDER = { min: 2, max: 60 };
const MAX_ACCOUNTS = 6;
const NUMBER_PATTERN = { Telebirr: /^\+?\d{9,15}$/, CBE: /^\d{13}$/ };

const refuse = (message) => new AppError(message, 400);

const text = (value, { min, max }) => {
  if (typeof value !== "string") return "";
  const clean = value.trim().replace(/\s+/g, " ");
  return clean.length >= min && clean.length <= max ? clean : "";
};

const nameOf = (value) => {
  const name = text(value, NAME);
  if (!name) throw refuse("Enter an organizer name of 2 to 80 characters");
  return name;
};

const phoneOf = (value) => {
  const phone = typeof value === "string" && value.length <= 30 ? normalizeEthiopianPhone(value) : "";
  if (!phone) throw refuse("Enter an Ethiopian mobile number, like 0911 234 567");
  return phone;
};

export const readNewOrganizer = (body) => ({
  organizationName: nameOf(body?.organizationName),
  phone: phoneOf(body?.phone),
});

export function readOrganizerChanges(body) {
  const readers = { organizationName: nameOf, phone: phoneOf };
  const entries = Object.entries(body ?? {});
  if (!entries.length || !entries.every(([key]) => Object.hasOwn(readers, key))) {
    throw refuse("Nothing to change");
  }
  return Object.fromEntries(entries.map(([key, value]) => [key, readers[key](value)]));
}

function readAccount(account) {
  const provider = account?.provider;
  if (provider !== "Telebirr" && provider !== "CBE") throw refuse("Choose Telebirr or CBE");
  const raw = account.accountNumber;
  const accountNumber = typeof raw === "string" ? raw.replace(/\s/g, "") : "";
  if (!NUMBER_PATTERN[provider].test(accountNumber)) {
    throw refuse(provider === "CBE" ? "A CBE account number has 13 digits" : "Enter the Telebirr number");
  }
  const receiverName = text(account.receiverName, HOLDER);
  if (!receiverName) throw refuse("Enter the name on the account");
  return { provider, accountNumber, receiverName, isActive: account.isActive !== false };
}

export function readPaymentAccounts(body) {
  const list = body?.paymentMethods;
  if (!Array.isArray(list) || list.length > MAX_ACCOUNTS) throw refuse("Nothing to change");
  return list.map(readAccount);
}
