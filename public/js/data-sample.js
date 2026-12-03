// Made-up restaurants and menus for Sample mode. They use the same shapes as
// Swiggy's MCP responses (search_restaurants and get_restaurant_menu), so the
// app reads sample and live data with the same code.

const restaurant = (id, name, cuisines, avgRating, costForTwo, deliveryTimeRange, deliveryTimeMinutes, extra = {}) => ({
  id,
  name,
  cuisines,
  avgRating,
  costForTwo,
  deliveryTimeRange,
  deliveryTimeMinutes,
  areaName: 'Near campus',
  availabilityStatus: 'OPEN',
  ...extra,
});

const RESTAURANTS = [
  restaurant('s-biryani', 'Night Owl Biryani', ['Biryani', 'Mughlai'], 4.3, '₹350 for two', '12-20 mins', 16, {
    offer: '20% off above ₹299',
    distanceKm: 3.1,
  }),
  restaurant('s-rolls', 'Gate 2 Rolls', ['Rolls', 'Fast Food'], 4.1, '₹200 for two', '10-18 mins', 14, { distanceKm: 1.2 }),
  restaurant('s-paratha', 'Midnight Paratha House', ['North Indian', 'Paratha'], 4.4, '₹250 for two', '20-35 mins', 28, {
    distanceKm: 3.8,
  }),
  restaurant('s-chai', 'Chai & Maggi Point', ['Snacks', 'Beverages'], 4.0, '₹150 for two', '8-12 mins', 10, {
    distanceKm: 0.9,
  }),
  restaurant('s-pizza', 'Hostel Slice Pizza', ['Pizza', 'Italian'], 3.9, '₹400 for two', '25-40 mins', 33, {
    offer: 'Free garlic bread above ₹399',
    distanceKm: 4.5,
  }),
  restaurant('s-dosa', 'Udupi Dosa Corner', ['South Indian'], 4.2, '₹200 for two', '15-25 mins', 20, {
    availabilityStatus: 'CLOSED',
    nextOpenTime: '7:00 AM',
    distanceKm: 2.4,
  }),
];

const item = (id, name, price, isVeg, extra = {}) => ({ id, name, price, isVeg, inStock: 1, ...extra });

const MENUS = {
  's-biryani': [
    {
      title: 'Biryani',
      items: [
        item('b1', 'Chicken Dum Biryani', 249, false, { isBestseller: true, description: 'Slow-cooked, serves 1' }),
        item('b2', 'Veg Dum Biryani', 199, true),
        item('b3', 'Egg Biryani', 219, false),
      ],
    },
    {
      title: 'Sides and drinks',
      items: [item('b4', 'Raita', 39, true), item('b5', 'Double ka Meetha', 79, true), item('b6', 'Masala Soda', 49, true)],
    },
  ],
  's-rolls': [
    {
      title: 'Rolls',
      items: [
        item('r1', 'Chicken Tikka Roll', 129, false, { isBestseller: true }),
        item('r2', 'Paneer Tikka Roll', 119, true),
        item('r3', 'Egg Roll', 79, false),
      ],
    },
    { title: 'Drinks', items: [item('r4', 'Cold Coffee', 89, true), item('r5', 'Lime Soda', 49, true)] },
  ],
  's-paratha': [
    {
      title: 'Parathas',
      items: [
        item('p1', 'Aloo Paratha with Curd', 99, true, { isBestseller: true }),
        item('p2', 'Paneer Paratha', 129, true),
        item('p3', 'Keema Paratha', 159, false),
      ],
    },
    { title: 'Meals', items: [item('p4', 'Rajma Chawal', 139, true), item('p5', 'Butter Chicken with 2 Rotis', 229, false)] },
  ],
  's-chai': [
    {
      title: 'Late-night snacks',
      items: [
        item('c1', 'Masala Maggi', 69, true, { isBestseller: true }),
        item('c2', 'Cheese Maggi', 89, true),
        item('c3', 'Bun Maska', 49, true),
      ],
    },
    { title: 'Chai', items: [item('c4', 'Cutting Chai', 25, true), item('c5', 'Ginger Chai', 35, true)] },
  ],
  's-pizza': [
    {
      title: 'Pizzas',
      items: [
        item('z1', 'Margherita (Medium)', 249, true),
        item('z2', 'Chicken Pepperoni (Medium)', 349, false, { isBestseller: true }),
        item('z3', 'Farmhouse (Medium)', 299, true),
      ],
    },
    { title: 'Sides', items: [item('z4', 'Garlic Bread', 119, true), item('z5', 'Choco Lava Cake', 99, true)] },
  ],
  's-dosa': [{ title: 'Dosas', items: [item('d1', 'Masala Dosa', 89, true), item('d2', 'Idli Vada', 69, true)] }],
};

/** Same shape as Swiggy's search_restaurants data. */
export function sampleSearch(query) {
  const q = String(query ?? '').trim().toLowerCase();
  const matches = (r) =>
    !q ||
    r.name.toLowerCase().includes(q) ||
    r.cuisines.some((c) => c.toLowerCase().includes(q)) ||
    (MENUS[r.id] ?? []).some((cat) => cat.items.some((i) => i.name.toLowerCase().includes(q)));
  const restaurants = RESTAURANTS.filter(matches);
  return { restaurants, dishes: [], query: q, totalRestaurants: restaurants.length, hasMore: false };
}

/** Same shape as Swiggy's get_restaurant_menu data. */
export function sampleMenu(restaurantId) {
  const categories = MENUS[restaurantId] ?? [];
  return { categories, totalCategories: categories.length, page: 1, pageSize: 8, hasMore: false };
}

/** The restaurant and dishes the "Play the story" demo uses. */
export const STORY = { restaurantId: 's-biryani', itemIds: ['b1', 'b4'] };
