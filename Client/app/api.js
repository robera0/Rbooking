// Calls to the Paysso server with the app's own tokens. Stands in for
// telegram/api.js (same names) when the app is built.
import { tx } from "../src/i18n/index.js";
import { noteEnd, noteStart } from "../src/insights/apiHooks.js";
import { appPath } from "./apiPaths.js";

const BASE = String(import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
const TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;

let tokens = { buyer: "", organizer: "" };
let onSignedOut = () => {};
let changes = 0;

export const apiBase = BASE;
export const setTokens = ({ token, organizerToken }) => {
  tokens = { buyer: token ?? "", organizer: organizerToken ?? "" };
};
export const whenSignedOut = (handler) => {
  onSignedOut = handler;
};
export const bearerToken = () => tokens.buyer || tokens.organizer;
export const tokenFor = (slot) => tokens[slot] ?? "";
/** Goes up with every saved change, so screens behind know to ask again. */
export const changeCount = () => changes;

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export const imageUrl = (path) => (/^(https?|data):/.test(path) ? path : `${BASE}/${path}`);

const request = (path, method, body, token) => {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  return fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body && !isForm && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: isForm ? body : body && JSON.stringify(body),
    signal: AbortSignal.timeout(isForm ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
  });
};

/** `as`: whose token goes with it; "none" for signing in. */
export async function api(path, { method = "GET", body, as = "buyer" } = {}) {
  const target = appPath(path);
  const token = tokens[as] ?? "";
  const noted = noteStart(method, target, body);
  let response;
  try {
    response = await request(target, method, body, token);
  } catch {
    noteEnd(noted, undefined, 0);
    throw new ApiError(tx("We couldn’t reach the server. Please check your connection and try again."), 0);
  }
  const data = await response.json().catch(() => ({}));
  noteEnd(noted, data, response.status, response.headers);
  if (response.ok) {
    if (method !== "GET") changes += 1;
    return data;
  }
  if (response.status === 401 && token) onSignedOut(as);
  // Below 500 the server's sentence is meant for the person.
  const message = response.status < 500 && data.message;
  throw new ApiError(message ? tx(message) : tx("Something went wrong. Please try again."), response.status, data);
}
