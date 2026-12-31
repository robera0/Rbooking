import { createTicketStore } from "./ticketStore.js";

// Asked for late: some browsers throw on the mere mention of localStorage.
const storage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
};

export const ticketStore = createTicketStore(storage);
