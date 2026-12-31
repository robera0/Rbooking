import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import api from "@/Context/api/api.config";

const ticketPath = (eventId, orderId) =>
  eventId ? `/tickets_home/${eventId}/${orderId}` : `/tickets_home/${orderId}`;

// Creates the order. Free tickets open straight away; paid ones go to the
// pay-and-verify screen.
export function useReserveTicket({ eventId, eventName }) {
  const [isReserving, setIsReserving] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const reserve = async ({ tier, quantity, phone, attendees, referralCode }) => {
    setIsReserving(true);
    try {
      const { data } = await api.post(`/api/auth/ticket/${tier._id}/purchase`, {
        quantity,
        phone,
        ...(attendees && { attendees }),
        ...(referralCode && { referralCode }),
      });
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      const order = data.userTicket;
      const totalAmount = tier.price * quantity;

      if (totalAmount === 0) {
        toast.success("Your free ticket is ready!", { duration: 4000 });
        navigate(ticketPath(eventId, order._id));
        return;
      }
      navigate(`/tickets_home/verify/${order._id}`, {
        state: {
          orderNo: order.orderNo,
          expiresAt: order.expiresAt,
          eventName,
          eventId,
          tierName: tier.name,
          totalAmount,
          quantity,
        },
      });
    } catch (error) {
      toast.error(
        (error?.response?.status < 500 && error?.response?.data?.message) ||
          "We couldn't reserve your tickets. Please try again.",
      );
    } finally {
      setIsReserving(false);
    }
  };

  return { reserve, isReserving };
}
