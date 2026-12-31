import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { ArrowLeft } from "lucide-react";
import api from "../../src/Context/api/api.config";
import { canOrderExtras } from "./extrasEligibility";
import ExtrasOrderForm from "./ExtrasOrderForm";
import ExtrasOrderCard from "./ExtrasOrderCard";
import {
  apiMessage,
  createAddonOrder,
  fetchEventAddonOrders,
  useAddonConfig,
} from "./extras.api";

// /admin/events/:eventId/extras - order wristbands / gate staff for an event.
export default function ExtrasPage() {
  const { eventId } = useParams();
  const queryClient = useQueryClient();
  const config = useAddonConfig();
  const [newOrderId, setNewOrderId] = useState(null);
  // Bumped after each order so the form starts empty again.
  const [formKey, setFormKey] = useState(0);

  const orders = useQuery({
    queryKey: ["addonOrders", eventId],
    queryFn: () => fetchEventAddonOrders(eventId),
  });

  const event = useQuery({
    queryKey: ["extrasEvent", eventId],
    queryFn: async () => (await api.get(`/api/events/${eventId}`)).data.event,
    retry: false,
  });
  // A missing or soft-deleted event answers 404, which must not fall through
  // to the order form.
  const eventClosed = event.isError || (event.isSuccess && !canOrderExtras(event.data));
  const eventLoading = event.isLoading;

  const create = useMutation({
    mutationFn: (items) => createAddonOrder(eventId, items),
    onSuccess: (order) => {
      setNewOrderId(order._id);
      setFormKey((k) => k + 1);
      toast.success("Order placed. Pay below to confirm it.");
      queryClient.invalidateQueries({ queryKey: ["addonOrders", eventId] });
    },
    onError: (err) => toast.error(apiMessage(err)),
  });

  const available = (config.data?.packages || []).filter((p) => p.available);

  return (
    <div className="w-full max-w-3xl space-y-6">
      <Link
        to="/admin/events"
        className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-gray-500 hover:text-white"
      >
        <ArrowLeft size={14} /> Events
      </Link>
      <div className="space-y-2 border-b border-white/[0.04] pb-5">
        <h1 className="text-2xl uppercase leading-none tracking-tighter md:text-4xl">
          Event <span className="text-[#FF7A00]">Extras</span>
        </h1>
        <p className="text-xs text-gray-500">
          Optional add-ons for your event: wristbands and people at the door to scan tickets.
        </p>
      </div>

      {config.isLoading || eventLoading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-[#1C1F22]" />
      ) : config.isError ? (
        <p className="rounded-2xl bg-red-500/10 p-4 text-sm text-red-300">{apiMessage(config.error)}</p>
      ) : eventClosed ? (
        <p className="rounded-2xl border border-white/[0.06] bg-[#1C1F22] p-5 text-sm text-gray-400">
          {event.isError
            ? "We couldn't find this event, so extras can't be ordered for it."
            : "This event has ended or is no longer active, so extras can't be ordered for it."}
        </p>
      ) : available.length === 0 ? (
        <p className="rounded-2xl border border-white/[0.06] bg-[#1C1F22] p-5 text-sm text-gray-400">
          Extras are not available right now. Please check back later.
        </p>
      ) : (
        <ExtrasOrderForm key={formKey} packages={available} onSubmit={(items) => create.mutate(items)} submitting={create.isPending} />
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-black uppercase tracking-tighter text-white">Your orders</h2>
        {orders.isLoading ? (
          <div className="h-24 animate-pulse rounded-2xl bg-[#1C1F22]" />
        ) : orders.isError ? (
          <p className="rounded-2xl bg-red-500/10 p-4 text-sm text-red-300">{apiMessage(orders.error)}</p>
        ) : orders.data.length === 0 ? (
          <p className="text-sm text-gray-500">No extras ordered for this event yet.</p>
        ) : (
          <ul className="space-y-3">
            {orders.data.map((order) => (
              <ExtrasOrderCard
                key={order._id}
                order={order}
                eventId={eventId}
                defaultOpen={order._id === newOrderId}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
