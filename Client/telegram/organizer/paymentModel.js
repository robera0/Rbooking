// Checks on a payment account before it is sent. The server checks the same.
const NUMBER = { Telebirr: /^\+?\d{9,15}$/, CBE: /^\d{13}$/ };

export const newAccount = (provider) => ({ provider, accountNumber: "", receiverName: "", isActive: true });

export function accountProblem({ provider, accountNumber, receiverName }) {
  if (!NUMBER[provider]?.test(accountNumber.replace(/\s/g, ""))) {
    return provider === "CBE" ? { number: "A CBE account number has 13 digits" } : { number: "Enter the Telebirr number" };
  }
  return receiverName.trim().length < 2 ? { name: "Enter the name on the account" } : null;
}
