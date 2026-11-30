import { useQuery } from "@tanstack/react-query";
import api from "../../src/Context/api/api.config";

const BASE = "/api/auth/admin";

export const apiMessage = (error, fallback = "Something went wrong. Please try again.") =>
  error?.response?.data?.message || fallback;

export const fetchAddonConfig = async () =>
  (await api.get(`${BASE}/addons/config`)).data.data;

export const fetchEventAddonOrders = async (eventId) =>
  (await api.get(`${BASE}/addon-orders`, { params: { eventId } })).data.data;

export const createAddonOrder = async (eventId, items) =>
  (await api.post(`${BASE}/events/${eventId}/addon-orders`, { items })).data.data;

export const verifyAddonOrder = async (orderId, receiptUrl) =>
  (await api.post(`${BASE}/addon-orders/${orderId}/verify`, { receiptUrl })).data.data;

export const cancelAddonOrder = async (orderId) =>
  (await api.post(`${BASE}/addon-orders/${orderId}/cancel`)).data.data;

export const ADDON_CONFIG_KEY = ["addonConfig"];

// Shared by the extras page and the entry points that hide themselves when
// nothing is on offer.
export function useAddonConfig() {
  return useQuery({
    queryKey: ADDON_CONFIG_KEY,
    queryFn: fetchAddonConfig,
    staleTime: 60_000,
  });
}
