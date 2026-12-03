import { useQuery } from "@tanstack/react-query";
import api from "@/Context/api/api.config";

// CBE is only offered when the server is able to verify CBE receipts, so a
// buyer is never asked to pay somewhere their payment cannot be checked.
export const useCbeEnabled = () =>
  useQuery({
    queryKey: ["paymentBanks"],
    queryFn: async () => (await api.get("/api/payment-banks")).data,
    staleTime: 5 * 60 * 1000,
  }).data?.cbe === true;
