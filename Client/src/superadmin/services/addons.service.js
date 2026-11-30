// Live HTTP calls for the Add-ons tab (same fetch + cookie pattern as the
// live events/admins calls in superadmin.service.js).

const BASE = `${import.meta.env.VITE_API_URL || ""}/api/auth/super_admin`;

async function request(path, { method = "GET", body } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  if (!response.ok) {
    throw new Error(json?.message || "Something went wrong. Please try again.");
  }
  return json;
}

export async function getAddonSettings() {
  const json = await request("/settings");
  return json.data.addons;
}

export async function saveAddonSettings(patch) {
  const json = await request("/settings/addons", { method: "PATCH", body: patch });
  return json.data;
}

export async function getAddonOrders({ status, search, page = 1, limit = 20 }) {
  const params = new URLSearchParams({ page, limit });
  if (status && status !== "all") params.set("status", status);
  if (search) params.set("search", search);
  const json = await request(`/addon-orders?${params.toString()}`);
  return { orders: json.data, meta: json.meta };
}

export async function getAddonOrder(id) {
  return (await request(`/addon-orders/${id}`)).data;
}

export async function setAddonOrderStatus(id, status, extra = {}) {
  const json = await request(`/addon-orders/${id}/status`, {
    method: "PATCH",
    body: { status, ...extra },
  });
  return json.data;
}
