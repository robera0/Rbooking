// Every club request in one place.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../Context/api/api.config";

const data = async (request) => (await request).data.data;
export const errorText = (error, fallback) => error?.response?.data?.message || fallback;

export const useClubs = () => useQuery({ queryKey: ["clubs"], queryFn: () => data(api.get("/api/clubs")) });

export const useClub = (clubId, night) =>
  useQuery({
    queryKey: ["club", clubId, night],
    queryFn: () => data(api.get(`/api/clubs/${clubId}`, { params: { night } })),
    refetchInterval: 30_000,
    placeholderData: (previous) => previous,
  });

export const useMyReservations = () =>
  useQuery({ queryKey: ["myReservations"], queryFn: () => data(api.get("/api/club-reservations")) });

export const useOwnClub = () => useQuery({ queryKey: ["ownClub"], queryFn: () => data(api.get("/api/club-owner/club")), retry: false });
export const useOwnTables = () => useQuery({ queryKey: ["ownTables"], queryFn: () => data(api.get("/api/club-owner/tables")), retry: false });
export const useOwnReservations = (night) =>
  useQuery({
    queryKey: ["ownReservations", night],
    queryFn: () => data(api.get("/api/club-owner/reservations", { params: { night } })),
    refetchInterval: 20_000,
    retry: false,
  });

// A change to anything here can change what the other screens show.
export const useClubAction = (run, options) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => data(run(api, input)),
    ...options,
    onSettled: () =>
      ["clubs", "club", "myReservations", "ownClub", "ownTables", "ownReservations"].forEach((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
  });
};
