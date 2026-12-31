import { useQuery } from "@tanstack/react-query";
import api from "../Context/api/api.config";
import { eventMap, mapLinkOf } from "./eventMap.js";

/** The event's map. While a pasted link is being looked up, `embedUrl` is null. */
export function useEventMap(event) {
  const eventId = event?._id;
  const { data, isLoading } = useQuery({
    queryKey: ["event-map", eventId],
    queryFn: async () => (await api.get(`/api/events/${eventId}/map`)).data,
    enabled: Boolean(eventId && mapLinkOf(event)),
    staleTime: Infinity,
    retry: false,
  });
  // When the lookup fails the map still shows the written address.
  const map = eventMap(event, data?.place);
  return map && isLoading ? { ...map, embedUrl: null } : map;
}
