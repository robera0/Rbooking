// What is taken from one request and its answer. Request bodies are never kept:
// only an event id (saving) and whether an event is being published.

const OBJECT_ID = /^[a-f0-9]{24}$/i;

const pathOf = (url) => {
  try {
    return new URL(url, "http://local").pathname;
  } catch {
    return "";
  }
};

const savedEvent = (body) => {
  try {
    // Axios passes the object; fetch is given text.
    const data = typeof body === "string" ? JSON.parse(body) : body;
    const id = data?.eventId;
    return typeof id === "string" && OBJECT_ID.test(id) ? id : "";
  } catch {
    return "";
  }
};

export function requestInfo(method = "GET", url = "", body) {
  const path = pathOf(url);
  return {
    method: String(method).toUpperCase(),
    path,
    ...(path === "/api/auth/wishlist/add" && { eventId: savedEvent(body) }),
    ...(path.startsWith("/api/auth/admin/") && typeof body?.get === "function" && { published: body.get("status") === "published" }),
  };
}

export function responseInfo(data, status = 0, headers = {}) {
  const id = headers?.["x-request-id"] ?? headers?.get?.("x-request-id") ?? "";
  const orderId = data?.userTicket?._id ?? "";
  return {
    status,
    message: status >= 400 && typeof data?.message === "string" ? data.message.slice(0, 300) : "",
    orderId: OBJECT_ID.test(orderId) ? orderId : "",
    requestId: /^[a-f0-9]{12}$/.test(id) ? id : "",
  };
}
