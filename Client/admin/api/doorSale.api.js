import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/Context/api/api.config";

export const ORGANIZER_DOOR_SALE = "/api/auth/admin/door-sale";
export const SUPERADMIN_DOOR_SALE = "/api/auth/super_admin/door-sale";

export const useDoorSaleOptions = (base) =>
  useQuery({
    queryKey: ["doorSaleOptions", base],
    queryFn: async () => (await api.get(`${base}/options`)).data.events || [],
  });

export const useDoorSale = (base) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ ticketId, receipt }) =>
      (await api.post(base, { ticketId, receipt })).data.sale,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doorSaleOptions"] });
      queryClient.invalidateQueries({ queryKey: ["adminTransactions"] });
    },
  });
};
