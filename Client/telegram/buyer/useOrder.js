import { api } from "../api.js";
import { useLoad } from "../useLoad.js";

/** One of the buyer's orders, from their ticket list. */
export function useOrder(orderId) {
  const load = async () => {
    const { events } = await api("/api/auth/tickets_home");
    return events.find((order) => order._id === orderId) ?? null;
  };
  return useLoad(load, orderId);
}
