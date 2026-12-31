import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "@/Context/api/api.config";
import { eventService } from "@/Context/ApiEvent";
import { findOrder, timeLeft } from "@/lib/checkout";

const defined = (object) =>
  Object.fromEntries(Object.entries(object || {}).filter(([, v]) => v != null));

// Everything the buyer needs to pay for an order: amount, deadline and the
// organizer's accounts. Works straight after reserving and when reopened
// later from "Tickets".
export function useOrderPayment(orderId, passedState) {
  const { tickets } = eventService();
  const order = { ...defined(passedState), ...defined(findOrder(tickets?.events, orderId)) };

  const accounts = useQuery({
    queryKey: ["event-payment", order.eventId],
    queryFn: async () => {
      const res = await api.get(`/api/events/${order.eventId}`);
      return res.data?.event?.adminId?.paymentMethods || [];
    },
    enabled: Boolean(order.eventId),
    // The buyer is away paying in Telebirr and comes back to this page.
    staleTime: 5 * 60 * 1000,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return {
    order,
    remaining: timeLeft(order.expiresAt, now),
    methods: accounts.data,
    methodsLoading: accounts.isLoading,
    methodsFailed: accounts.isError,
    retryMethods: accounts.refetch,
  };
}
