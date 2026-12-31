import { api } from "../api.js";
import { useLoad } from "../useLoad.js";

export const fetchOrganizer = async () => (await api("/api/telegram/organizer", { as: "organizer" })).organizer;

export const useOrganizer = () => useLoad(fetchOrganizer, "organizer");
