// Ethiopian mobile numbers: 9 digits starting 9 (Ethio telecom) or 7
// (Safaricom), written with or without +251 or a leading 0. The website uses
// the same rule (Client/src/lib/phone.js).
export function normalizeEthiopianPhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  const local = digits.replace(/^251/, "").replace(/^0/, "");
  return /^[79]\d{8}$/.test(local) ? `+251${local}` : "";
}
