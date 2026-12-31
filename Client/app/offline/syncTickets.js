// Asks the server for the buyer's tickets and saves the paid ones, with each
// person's own code.
const seatsFor = async (request, order, previous) => {
  if (order.status !== "paid" || order.quantity < 2) return null;
  try {
    return (await request(`/api/auth/tickets_home/${order._id}/seats`)).seats;
  } catch {
    // The codes saved before are still good.
    return previous ?? null;
  }
};

/** `current()` is false once that account has signed out: nothing is kept then. */
export async function syncTickets({ request, store, email, current }) {
  const { events } = await request("/api/auth/tickets_home");
  const before = store.read(email)?.seats ?? {};
  const found = await Promise.all(events.map(async (order) => [order._id, await seatsFor(request, order, before[order._id])]));
  const seats = Object.fromEntries(found.filter(([, list]) => list?.length));
  if (!current()) return null;
  store.write(email, events, seats);
  return { orders: events, seats };
}

/** No answer, or the server is in trouble: show what was saved. */
export const isUnreachable = (error) => error?.status === 0 || error?.status >= 500;
