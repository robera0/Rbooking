import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/Context/api/api.config";

const BASE = "/api/auth/admin/door-sale";

export const useDoorSaleOptions = () =>
  useQuery({
    queryKey: ["doorSaleOptions"],
    queryFn: async () => (await api.get(`${BASE}/options`)).data.events || [],
  });

export const useDoorSale = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ ticketId, receipt }) =>
      (await api.post(BASE, { ticketId, receipt })).data.sale,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doorSaleOptions"] });
      queryClient.invalidateQueries({ queryKey: ["adminTransactions"] });
    },
  });
};
