// Calls to the Paysso server. The token is kept in memory only: cookies can be
// blocked inside Telegram.
import { tx } from "../src/i18n/index.js";
import { noteEnd, noteStart } from "../src/insights/apiHooks.js";

const BASE = String(import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

// The buyer account, and the organizer account once one is connected.
let tokens = { buyer: "", organizer: "" };
let onSignedOut = () => {};

export const setTokens = ({ token, organizerToken }) => {
  tokens = { buyer: token ?? "", organizer: organizerToken ?? "" };
};
export const whenSignedOut = (handler) => {
  onSignedOut = handler;
};

// Visit counting sends it in the body (see src/insights).
export const bearerToken = () => tokens.buyer || tokens.organizer;

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export const imageUrl = (path) => (/^https?:/.test(path) ? path : `${BASE}/${path}`);

export async function api(path, { method = "GET", body, as = "buyer" } = {}) {
  const token = tokens[as];
  // A picture upload sets its own Content-Type, with the boundary.
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let response;
  const noted = noteStart(method, path, body);
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body && !isForm && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: isForm ? body : body && JSON.stringify(body),
    });
  } catch {
    noteEnd(noted, undefined, 0);
    throw new ApiError(tx("We couldn’t reach the server. Please check your connection and try again."), 0);
  }
  const data = await response.json().catch(() => ({}));
  noteEnd(noted, data, response.status, response.headers);
  if (response.ok) return data;
  if (response.status === 401 && token) onSignedOut();
  // Below 500 the server's sentence is meant for the person.
  const message = response.status < 500 && data.message;
  throw new ApiError(message || tx("Something went wrong. Please try again."), response.status, data);
}
