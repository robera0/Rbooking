// Loads what the form starts from: the organizer and, when editing, the event.
import { api } from "../api.js";
import { useLoad } from "../useLoad.js";
import { Failed, Loading } from "../ui/States.jsx";
import { fetchOrganizer } from "./organizerApi.js";
import EventForm from "./EventForm.jsx";

const load = async (eventId) => {
  const [organizer, details] = await Promise.all([fetchOrganizer(), eventId ? api(`/api/events/${eventId}`) : {}]);
  return { organizer, event: details.event, tickets: details.tickets };
};

export default function EventEditor({ eventId, setGuard, onSaved }) {
  const { data, error, loading, reload } = useLoad(() => load(eventId), eventId ?? "new");
  if (!data && loading) return <Loading />;
  if (!data) return <Failed error={error} onRetry={reload} />;
  return <EventForm loaded={data} setGuard={setGuard} onSaved={onSaved} />;
}
