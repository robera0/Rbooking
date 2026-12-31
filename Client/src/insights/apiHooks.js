// Called around every request the app makes. Only the method, path, status and
// the server's sentence are passed on; bodies never are.
import { emit } from "./track.js";
import { requestInfo, responseInfo } from "./apiInfo.js";

const OWN = /^\/api\/(insights|config|health)/;

const note = (info, more) => {
  if (info.path && !OWN.test(info.path)) emit({ type: "api", ...info, ...more });
};

export function noteStart(method, url, body) {
  try {
    const info = requestInfo(method, url, body);
    note(info, { phase: "start" });
    return info;
  } catch {
    return null;
  }
}

export function noteEnd(info, data, status, headers) {
  try {
    if (info) note(info, { phase: "end", ...responseInfo(data, status, headers) });
  } catch {
    // Never in the way of the answer.
  }
}

// Axios interceptors. A retried request (after a new token) is one attempt.
export function axiosStart(config) {
  if (!config._retry) config.insight = noteStart(config.method, config.url, config.data);
  return config;
}

export function axiosDone(response) {
  noteEnd(response.config?.insight, response.data, response.status, response.headers);
  return response;
}

// The app renews the token after a 401 and asks again, so that answer is not
// the result. api.config.js uses the same rule.
export const willRefresh = (error) => {
  const url = error?.config?.url ?? "";
  return error?.response?.status === 401 && !error.config?._retry &&
    !url.includes("/api/auth/login") && !url.includes("/api/auth/tokens");
};

/** The request really ended like this. */
export function axiosGaveUp(error) {
  noteEnd(error?.config?.insight, error?.response?.data, error?.response?.status ?? 0, error?.response?.headers);
}

export function axiosFailed(error) {
  if (error?.code !== "ERR_CANCELED" && !willRefresh(error)) axiosGaveUp(error);
  return Promise.reject(error);
}
