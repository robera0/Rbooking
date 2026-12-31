// Paid tickets kept on the phone so they open with no internet. One account at
// a time, and only ever read back for that account.
const KEY = "paysso-tickets";

export function createTicketStore(storage, now = () => Date.now()) {
  const clear = () => {
    try {
      storage.removeItem(KEY);
    } catch {
      // No storage: nothing was kept either.
    }
  };
  const read = (email) => {
    try {
      const saved = JSON.parse(storage.getItem(KEY));
      return email && saved?.email === email && Array.isArray(saved.orders) ? saved : null;
    } catch {
      return null;
    }
  };
  const write = (email, orders, seats = {}) => {
    const paid = orders.filter((order) => order.status === "paid");
    const kept = Object.fromEntries(paid.filter((order) => seats[order._id]).map((order) => [order._id, seats[order._id]]));
    try {
      storage.setItem(KEY, JSON.stringify({ email, savedAt: now(), orders: paid, seats: kept }));
    } catch {
      // A full phone: an old copy must not pass for this one.
      clear();
    }
  };
  return { read, write, clear };
}
