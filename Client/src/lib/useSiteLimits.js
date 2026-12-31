// The limits the super admin set, so the website never quotes its own.
import { useQuery } from "@tanstack/react-query";
import api from "../Context/api/api.config";

export const DEFAULT_SITE_LIMITS = { holdMinutes: 30, freeTicketsPerEvent: 4, invitationMax: 20 };

export const useSiteLimits = () => {
  const { data } = useQuery({
    queryKey: ["siteLimits"],
    queryFn: async () => (await api.get("/api/config")).data,
    staleTime: 5 * 60 * 1000,
  });
  return { ...DEFAULT_SITE_LIMITS, ...data };
};
