// Turns Swiggy MCP responses (and the sample data, which uses the same shapes)
// into the simple objects the screens use.

import { etaWindow } from './nightmode.js';

const safeImage = (url) => (typeof url === 'string' && /^https:\/\//.test(url) ? url : null);
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export function normRestaurant(r) {
  const minutes = number(r?.deliveryTimeMinutes);
  const eta = etaWindow(r?.deliveryTimeRange, minutes ?? undefined);
  const typical = minutes ?? (eta ? Math.round((eta.min + eta.max) / 2) : null);
  return {
    id: r?.id ?? null,
    name: r?.name ?? 'Restaurant',
    cuisines: Array.isArray(r?.cuisines) ? r.cuisines : [],
    rating: number(r?.avgRating),
    costForTwo: r?.costForTwo ?? null,
    etaLabel: r?.deliveryTimeRange ?? (typical ? `${typical} mins` : null),
    eta,
    etaTypical: typical,
    isOpen: String(r?.availabilityStatus ?? 'OPEN').toUpperCase() === 'OPEN',
    nextOpenTime: r?.nextOpenTime ?? null,
    offer: r?.offer ?? null,
    imageUrl: safeImage(r?.imageUrl),
    distanceKm: number(r?.distanceKm),
  };
}

export function normRestaurants(data) {
  return {
    restaurants: (Array.isArray(data?.restaurants) ? data.restaurants : []).map(normRestaurant),
    nextOffset: data?.nextOffset ?? null,
    hasMore: Boolean(data?.hasMore),
  };
}

function normItem(item) {
  if (!item?.name) return null;
  return {
    id: item.id ?? item.menu_item_id ?? null,
    name: item.name,
    description: item.description ?? '',
    price: number(item.price),
    isVeg: item.isVeg === true || item.isVeg === 1,
    isBestseller: Boolean(item.isBestseller),
    inStock: item.inStock == null ? true : Boolean(item.inStock),
  };
}

/**
 * Swiggy doesn't say whether menu prices are in rupees or paise. If the typical
 * price is far above the restaurant's "cost for two", treat prices as paise.
 */
export function priceScale(prices, costForTwoText) {
  const sorted = prices.filter((p) => Number.isFinite(p)).sort((a, b) => a - b);
  if (!sorted.length) return 1;
  const median = sorted[Math.floor(sorted.length / 2)];
  const costForTwo = Number(/(\d[\d,]*)/.exec(costForTwoText ?? '')?.[1]?.replace(/,/g, ''));
  if (Number.isFinite(costForTwo) && costForTwo > 0) return median > costForTwo * 5 ? 0.01 : 1;
  return median > 2000 ? 0.01 : 1;
}

export function normMenu(data, costForTwoText) {
  const sections = [];
  const add = (title, items) => {
    const list = (Array.isArray(items) ? items : []).map(normItem).filter(Boolean);
    if (list.length) sections.push({ title: title || 'Menu', items: list });
  };
  const categories = Array.isArray(data?.categories) ? data.categories : data?.categories ? [data.categories] : [];
  for (const c of categories) {
    if (Array.isArray(c?.subcategories)) {
      for (const sub of c.subcategories) add(`${c.title} · ${sub.title}`, sub.items);
    } else {
      add(c?.title, c?.items);
    }
  }
  const scale = priceScale(sections.flatMap((s) => s.items.map((i) => i.price)), costForTwoText);
  if (scale !== 1) {
    for (const s of sections) for (const i of s.items) if (i.price != null) i.price = Math.round(i.price * scale);
  }
  return {
    sections,
    page: number(data?.page) ?? 1,
    hasMore: Boolean(data?.hasMore),
  };
}

export function normOrders(data) {
  return (Array.isArray(data?.orders) ? data.orders : []).map((o) => ({
    orderId: o.orderId,
    title: o.title ?? 'Order',
    subtitle: o.subtitle ?? '',
    etaText: o.etaText ?? null,
    status: o.orderStatus ?? '',
    progress: Number.parseFloat(o.progressPercentage),
  }));
}

export function normDeliveryStatus(d) {
  return {
    deliveryBy: number(d?.deliveryBy),
    serverNow: number(d?.serverNow),
    etaText: d?.etaText ?? null,
    statusText: d?.statusText ?? null,
    delivered: d?.delivered === true,
    cancelled: d?.cancelled === true,
    disabled: d?.disabled === true,
    pollIntervalSec: number(d?.pollIntervalSec),
  };
}
