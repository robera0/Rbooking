// The event lists, asked for only by pages that show them. An event's own page
// does not, so its picture and tickets are not kept waiting.
import { useQuery } from "@tanstack/react-query";
import { useService } from "@/Context/ServiceContext";
import api from "@/Context/api/api.config";

const dayOf = (date) => {
  if (!(date instanceof Date)) return "";
  const two = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

const fetchEvents = async ({ queryKey }) => {
  const [, type, artist, date, venues, search] = queryKey;
  const filters = Object.entries({ type, artist, venues, date, search })
    .map(([name, value]) => [name, value?.trim()])
    .filter(([, value]) => value);
  const res = await api.get(`/api/events?${new URLSearchParams(filters)}`);
  return res.data;
};

export function useEventList() {
  const { type, artist, date, venues, search } = useService();
  const { data: events, isLoading: eventLoading } = useQuery({
    queryKey: ["event", type, artist, dayOf(date), venues, search],
    queryFn: fetchEvents,
  });
  return { events, eventLoading };
}

export function useFeaturedEvents() {
  const { data } = useQuery({
    queryKey: ["featuredEvents"],
    queryFn: async () => (await api.get("/api/featuredEvents")).data,
  });
  return data;
}
