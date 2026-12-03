// Calls the local server, which talks to Swiggy's Food MCP server (read-only).

async function request(url, options = {}) {
  const method = options.method ?? 'GET';
  const headers = method === 'GET' ? {} : { 'x-night-mode': '1' };
  const res = await fetch(url, { ...options, headers: { ...headers, ...options.headers } });
  let body = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON: fall through to the status-based message.
  }
  if (!res.ok) {
    throw Object.assign(new Error(body?.error || `Request failed (${res.status}).`), { status: res.status });
  }
  return body;
}

const query = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

export const liveApi = {
  status: () => request('/api/live/status'),
  connect: () => request('/api/live/connect', { method: 'POST' }),
  disconnect: () => request('/api/live/disconnect', { method: 'POST' }),
  addresses: () => request('/api/live/addresses'),
  search: (q, addressId, offset) => request(`/api/live/restaurants?${query({ query: q, addressId, offset })}`),
  menu: (restaurantId, addressId, page) => request(`/api/live/menu?${query({ restaurantId, addressId, page })}`),
  orders: () => request('/api/live/orders'),
  track: (orderId) => request(`/api/live/track?${query({ orderId })}`),
  deliveryStatus: (orderId) => request(`/api/live/delivery-status?${query({ orderId })}`),
};

export const campusApi = {
  get: () => request('/api/campus'),
  defaults: () => request('/api/campus/defaults'),
  save: (campus) =>
    request('/api/campus', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(campus),
    }),
};
